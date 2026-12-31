const fs = require('fs');
const os = require('os');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const { getExt, nomeSeguro } = require('./util');
const { garantirFfmpeg } = require('./ffmpeg');

let ytdl;
async function clienteYtdl() {
    if (!ytdl) {
        const { Ytdl } = await import('@distube/ytdl-core');
        ytdl = new Ytdl();
    }
    return ytdl;
}

function combina(url) {
    return /youtube\.com|youtu\.be/i.test(url);
}

const ID_VIDEO = /^[\w-]{11}$/;

function idDoYoutube(entrada) {
    const texto = String(entrada || '').trim();
    if (ID_VIDEO.test(texto)) return texto;

    let url;
    try {
        url = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`);
    } catch {
        return null;
    }

    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    const youtube = host === 'youtu.be'
        || host === 'youtube.com'
        || host.endsWith('.youtube.com')
        || host === 'youtube-nocookie.com'
        || host.endsWith('.youtube-nocookie.com');
    if (!youtube) return null;

    if (host === 'youtu.be') {
        const id = url.pathname.split('/').filter(Boolean)[0];
        return ID_VIDEO.test(id) ? id : null;
    }

    const v = url.searchParams.get('v');
    if (v && ID_VIDEO.test(v)) return v;

    const caminho = url.pathname.match(/^\/(?:shorts|embed|live|v|e)\/([\w-]{11})(?:\/|$)/);
    if (caminho) return caminho[1];

    const lista = url.searchParams.get('list') || '';
    if (/^RD/i.test(lista) && !/^RDCLAK/i.test(lista)) {
        const mix = lista.match(/([\w-]{11})$/);
        if (mix && ID_VIDEO.test(mix[1])) return mix[1];
    }

    return null;
}

function urlDoVideo(entrada) {
    const id = idDoYoutube(entrada);
    if (id) return `https://www.youtube.com/watch?v=${id}`;
    if (/youtube\.com\/playlist/i.test(entrada) || /[?&]list=/i.test(entrada)) {
        throw new Error('Este link é de uma playlist. Abra o vídeo e copie o link dele.');
    }
    return entrada;
}

function erroAmigavel(err) {
    const msg = String(err && err.message || err || '');
    if (/not a bot|Sign in to confirm/i.test(msg)) {
        return 'O YouTube bloqueou este servidor. No computador, use o LinkDrop local.';
    }
    if (/Not a YouTube video URL/i.test(msg)) {
        return 'Este link do YouTube não é de um vídeo. Abra o vídeo e copie o link dele.';
    }
    return msg;
}

function salvarTemp(stream, destino) {
    return new Promise((resolve, reject) => {
        const writer = fs.createWriteStream(destino);
        stream.pipe(writer);
        writer.on('finish', resolve);
        writer.on('error', reject);
        stream.on('error', reject);
    });
}

async function info(url) {
    let dados;
    try {
        url = urlDoVideo(url);
        dados = await (await clienteYtdl()).getInfo(url);
    } catch (err) {
        throw new Error(erroAmigavel(err));
    }
    const { videoDetails } = dados;

    const melhorAudio = dados.formats
        .filter(f => f.hasAudio && !f.hasVideo && f.url && f.container === 'mp4')
        .sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0))[0]
        || dados.formats.filter(f => f.hasAudio && !f.hasVideo && f.url)
            .sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0))[0];

    const qualidadesVistas = new Set();
    const opcoesMerge = dados.formats
        .filter(f => f.hasVideo && !f.hasAudio && f.url && f.height && f.contentLength)
        .sort((a, b) => {
            if (b.height !== a.height) return b.height - a.height;
            return (a.container === 'mp4' ? 0 : 1) - (b.container === 'mp4' ? 0 : 1);
        })
        .filter(f => {
            if (qualidadesVistas.has(f.height)) return false;
            qualidadesVistas.add(f.height);
            return true;
        })
        .slice(0, 6)
        .map(f => ({
            videoItag: f.itag,
            audioItag: melhorAudio?.itag,
            qualidade: f.qualityLabel || f.quality,
            altura: f.height,
            tamanhoAprox: f.contentLength
                ? (parseInt(f.contentLength, 10) / 1024 / 1024).toFixed(0) + ' MB'
                : '?',
            urlMerge: `/merge?videoItag=${f.itag}&audioItag=${melhorAudio?.itag}&url=${encodeURIComponent(url)}`,
        }));

    const formatos = dados.formats
        .filter(f => f.url && f.contentLength)
        .map(f => ({
            itag: f.itag,
            mimeType: f.mimeType?.split(';')[0],
            qualidade: f.qualityLabel || f.quality || (f.audioBitrate ? f.audioBitrate + 'kbps' : '—'),
            tamanho: (parseInt(f.contentLength, 10) / 1024 / 1024).toFixed(1) + ' MB',
            temAudio: !!f.hasAudio,
            temVideo: !!f.hasVideo,
            ext: getExt(f.mimeType),
            urlProxy: `/stream?itag=${f.itag}&url=${encodeURIComponent(url)}`,
        }))
        .sort((a, b) => {
            if (a.temVideo !== b.temVideo) return a.temVideo ? -1 : 1;
            return parseFloat(b.tamanho) - parseFloat(a.tamanho);
        });

    return {
        fonte: 'youtube',
        titulo: videoDetails.title,
        autor: videoDetails.author?.name || videoDetails.author || '—',
        thumbnail: videoDetails.thumbnails?.at(-1)?.url || '',
        formatos,
        opcoesMerge: opcoesMerge.length ? opcoesMerge : null,
    };
}

async function stream(req, res) {
    const { itag, url } = req.query;
    if (!url) return res.status(400).json({ erro: '"url" não fornecida' });

    let decoded, ytdl, dados;
    try {
        decoded = urlDoVideo(decodeURIComponent(url));
        ytdl = await clienteYtdl();
        dados = await ytdl.getInfo(decoded);
    } catch (err) {
        throw new Error(erroAmigavel(err));
    }
    const formato = dados.formats.find(f => f.itag === parseInt(itag, 10));
    if (!formato?.url) return res.status(404).json({ erro: 'Formato não encontrado' });

    const titulo = nomeSeguro(dados.videoDetails.title);
    const ext = getExt(formato.mimeType);
    const nome = `${titulo}_${formato.qualityLabel || formato.quality || itag}.${ext}`;

    res.setHeader('Content-Type', formato.mimeType?.split(';')[0] || 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${nome}"`);
    if (formato.contentLength) res.setHeader('Content-Length', formato.contentLength);

    ytdl.download(decoded, { format: formato }).pipe(res);
}

async function merge(req, res) {
    const { videoItag, audioItag, url } = req.query;
    if (!url || !videoItag || !audioItag) {
        return res.status(400).json({ erro: 'Parâmetros insuficientes' });
    }

    const id = Date.now();
    const tmpVideo = path.join(os.tmpdir(), `ytv_${id}.mp4`);
    const tmpAudio = path.join(os.tmpdir(), `yta_${id}.m4a`);
    const tmpOutput = path.join(os.tmpdir(), `yto_${id}.mp4`);

    const limpar = () => {
        [tmpVideo, tmpAudio, tmpOutput].forEach(f => {
            try { fs.unlinkSync(f); } catch {}
        });
    };

    try {
        const decodedUrl = urlDoVideo(decodeURIComponent(url));
        const ytdl = await clienteYtdl();
        const dados = await ytdl.getInfo(decodedUrl);
        const titulo = nomeSeguro(dados.videoDetails.title);
        const videoFmtObj = dados.formats.find(f => f.itag === parseInt(videoItag, 10));
        const audioFmtObj = dados.formats.find(f => f.itag === parseInt(audioItag, 10));

        if (!videoFmtObj) throw new Error(`Formato de vídeo itag=${videoItag} não encontrado`);
        if (!audioFmtObj) throw new Error(`Formato de áudio itag=${audioItag} não encontrado`);

        await Promise.all([
            salvarTemp(ytdl.download(decodedUrl, { format: videoFmtObj }), tmpVideo),
            salvarTemp(ytdl.download(decodedUrl, { format: audioFmtObj }), tmpAudio),
        ]);

        if (fs.statSync(tmpVideo).size === 0 || fs.statSync(tmpAudio).size === 0) {
            throw new Error('Um dos arquivos temp está vazio');
        }

        garantirFfmpeg();

        const precisaTranscodar = videoFmtObj.container === 'webm' || videoFmtObj.mimeType?.includes('webm');
        const videoOpts = precisaTranscodar
            ? ['-c:v libx264', '-preset fast', '-crf 23']
            : ['-c:v copy'];

        await new Promise((resolve, reject) => {
            ffmpeg()
                .input(tmpVideo)
                .input(tmpAudio)
                .outputOptions([
                    '-map 0:v:0',
                    '-map 1:a:0',
                    ...videoOpts,
                    '-c:a aac',
                ])
                .output(tmpOutput)
                .on('end', resolve)
                .on('error', reject)
                .run();
        });

        res.download(tmpOutput, `${titulo || 'youtube'}.mp4`, (err) => {
            if (err) console.error('[/merge] erro ao enviar:', err.message);
            limpar();
        });
    } catch (err) {
        limpar();
        throw new Error(erroAmigavel(err));
    }
}

module.exports = { combina, info, stream, merge };
