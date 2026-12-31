const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
const { decodeHtml, nomeSeguro, hostPermitido, enviarStream } = require('./util');

ffmpeg.setFfmpegPath(ffmpegPath);

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function combina(url) {
    return /(?:^|\.)xvideos\.com\//i.test(url) && /\/video/i.test(url);
}

function pegar(html, chave) {
    const m = html.match(new RegExp(`html5player\\.set${chave}\\('([^']+)'\\)`));
    return m ? m[1] : '';
}

function absoluto(base, caminho) {
    if (/^https?:\/\//i.test(caminho)) return caminho;
    return new URL(caminho, base).href;
}

async function lerPagina(url) {
    const r = await axios.get(url, {
        timeout: 25000,
        maxRedirects: 5,
        headers: {
            'User-Agent': UA,
            Accept: 'text/html',
            Referer: 'https://www.xvideos.com/',
        },
        validateStatus: () => true,
    });
    const html = String(r.data || '');
    if (r.status !== 200 || !html) {
        throw new Error('Não foi possível abrir este vídeo do XVideos');
    }
    if (/This video has been deleted|page-error|video-deleted/i.test(html) && !html.includes('setVideoUrlHigh')) {
        throw new Error('Este vídeo do XVideos não está disponível');
    }
    return html;
}

async function lerTexto(url) {
    const r = await axios.get(url, {
        timeout: 20000,
        headers: { 'User-Agent': UA, Referer: 'https://www.xvideos.com/' },
    });
    return String(r.data || '');
}

function qualidadesHls(master, masterUrl) {
    const linhas = master.split(/\r?\n/);
    const lista = [];
    for (let i = 0; i < linhas.length; i++) {
        const info = linhas[i].match(/RESOLUTION=\d+x(\d+).*NAME="([^"]+)"/i)
            || linhas[i].match(/NAME="([^"]+)".*RESOLUTION=\d+x(\d+)/i);
        if (!info || !linhas[i + 1] || linhas[i + 1].startsWith('#')) continue;
        const altura = Number(info[1].match(/^\d+$/) ? info[1] : info[2]);
        const nome = info[2] && /p$/i.test(info[2]) ? info[2] : `${altura}p`;
        lista.push({
            qualidade: nome,
            altura: altura || 0,
            playlist: absoluto(masterUrl, linhas[i + 1].trim()),
        });
    }
    return lista.sort((a, b) => b.altura - a.altura);
}

async function info(url) {
    if (!combina(url)) throw new Error('Link do XVideos inválido');

    const html = await lerPagina(url);
    const high = pegar(html, 'VideoUrlHigh');
    const low = pegar(html, 'VideoUrlLow');
    const hls = pegar(html, 'VideoHLS');
    const titulo = decodeHtml(pegar(html, 'VideoTitle')
        || (html.match(/property="og:title" content="([^"]+)"/) || [])[1]
        || 'Vídeo do XVideos');
    const autor = decodeHtml(pegar(html, 'UploaderName') || 'XVideos');
    const thumbnail = decodeHtml((html.match(/property="og:image" content="([^"]+)"/) || [])[1] || pegar(html, 'ThumbUrl169') || '');
    const nome = nomeSeguro(titulo) || 'xvideos';

    const formatos = [];
    if (high) {
        formatos.push({
            itag: 'high', mimeType: 'video/mp4', qualidade: '360p', tamanho: '?',
            temAudio: true, temVideo: true, ext: 'mp4',
            urlProxy: `/xv-stream?url=${encodeURIComponent(high)}&nome=${encodeURIComponent(nome + '_360p')}`,
        });
    }
    if (low) {
        formatos.push({
            itag: 'low', mimeType: 'video/mp4', qualidade: '240p', tamanho: '?',
            temAudio: true, temVideo: true, ext: 'mp4',
            urlProxy: `/xv-stream?url=${encodeURIComponent(low)}&nome=${encodeURIComponent(nome + '_240p')}`,
        });
    }

    let opcoesMerge = null;
    if (hls) {
        try {
            const master = await lerTexto(hls);
            const lista = qualidadesHls(master, hls).filter(q => q.altura >= 480);
            if (lista.length) {
                opcoesMerge = lista.map(q => ({
                    qualidade: q.qualidade,
                    altura: q.altura,
                    tamanhoAprox: '?',
                    urlMerge: `/xv-merge?url=${encodeURIComponent(url)}&qualidade=${encodeURIComponent(q.qualidade)}`,
                }));
            }
        } catch {}
    }

    if (!formatos.length && !opcoesMerge) {
        throw new Error('Não achei o arquivo deste vídeo do XVideos');
    }

    return {
        fonte: 'xvideos',
        titulo,
        autor,
        thumbnail,
        formatos,
        opcoesMerge,
    };
}

async function stream(req, res) {
    const { url, nome } = req.query;
    if (!url) return res.status(400).json({ erro: '"url" não fornecida' });

    const videoUrl = decodeURIComponent(url);
    if (!hostPermitido(videoUrl, /(^|\.)xvideos-cdn\.com$/i)) {
        return res.status(400).json({ erro: 'URL de vídeo inválida' });
    }

    await enviarStream(res, videoUrl, {
        ua: UA,
        referer: 'https://www.xvideos.com/',
        nome: nome || 'xvideos',
    });
}

function segmentosDaPlaylist(texto, playlistUrl) {
    return texto
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l && !l.startsWith('#'))
        .map(l => absoluto(playlistUrl, l));
}

async function baixarArquivo(url, destino) {
    const r = await axios.get(url, {
        responseType: 'stream',
        timeout: 60000,
        headers: { 'User-Agent': UA, Referer: 'https://www.xvideos.com/' },
    });
    await new Promise((resolve, reject) => {
        const writer = fs.createWriteStream(destino);
        r.data.pipe(writer);
        writer.on('finish', resolve);
        writer.on('error', reject);
        r.data.on('error', reject);
    });
}

async function merge(req, res) {
    const { url, qualidade } = req.query;
    if (!url || !qualidade) {
        return res.status(400).json({ erro: 'Parâmetros insuficientes' });
    }

    const paginaUrl = decodeURIComponent(url);
    if (!combina(paginaUrl)) {
        return res.status(400).json({ erro: 'URL do XVideos inválida' });
    }

    const html = await lerPagina(paginaUrl);
    const hls = pegar(html, 'VideoHLS');
    if (!hls) throw new Error('Este vídeo não tem qualidade alta');

    const master = await lerTexto(hls);
    const alvo = qualidadesHls(master, hls).find(q => q.qualidade === qualidade);
    if (!alvo) throw new Error('Qualidade não encontrada');

    const playlist = await lerTexto(alvo.playlist);
    if (playlist.includes('#EXT-X-KEY')) {
        throw new Error('Este vídeo usa proteção e não pode ser unido');
    }

    const partes = segmentosDaPlaylist(playlist, alvo.playlist);
    if (!partes.length) throw new Error('Lista de partes vazia');

    const id = Date.now();
    const pasta = path.join(os.tmpdir(), `xv_${id}`);
    const listaPath = path.join(pasta, 'lista.txt');
    const saida = path.join(pasta, 'video.mp4');
    fs.mkdirSync(pasta, { recursive: true });

    const limpar = () => {
        try { fs.rmSync(pasta, { recursive: true, force: true }); } catch {}
    };

    try {
        const arquivos = [];
        for (let i = 0; i < partes.length; i++) {
            if (!hostPermitido(partes[i], /(^|\.)xvideos-cdn\.com$/i)) {
                throw new Error('Segmento de vídeo inválido');
            }
            const dest = path.join(pasta, `p${String(i).padStart(4, '0')}.ts`);
            await baixarArquivo(partes[i], dest);
            arquivos.push(dest);
        }

        fs.writeFileSync(listaPath, arquivos.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));

        await new Promise((resolve, reject) => {
            ffmpeg()
                .input(listaPath)
                .inputOptions(['-f concat', '-safe 0'])
                .outputOptions(['-c copy', '-bsf:a aac_adtstoasc'])
                .output(saida)
                .on('end', resolve)
                .on('error', reject)
                .run();
        });

        const titulo = nomeSeguro(pegar(html, 'VideoTitle') || 'xvideos') || 'xvideos';
        res.download(saida, `${titulo}_${qualidade}.mp4`, (err) => {
            if (err) console.error('[/xv-merge] erro ao enviar:', err.message);
            limpar();
        });
    } catch (err) {
        limpar();
        throw err;
    }
}

module.exports = { combina, info, stream, merge };
