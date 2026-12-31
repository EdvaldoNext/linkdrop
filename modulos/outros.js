const fs = require('fs');
const os = require('os');
const path = require('path');
const dns = require('dns').promises;
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');
const { nomeSeguro } = require('./util');
const { caminhoFfmpeg } = require('./ffmpeg');

const executar = promisify(execFile);
const COOKIES = path.join(__dirname, '..', 'cookies.txt');
const SESSOES = new Map();
const VALIDADE_MS = 30 * 60 * 1000;

const DRM = [
    'netflix.com', 'disneyplus.com', 'primevideo.com', 'spotify.com',
    'crunchyroll.com', 'hbomax.com', 'max.com', 'hulu.com', 'deezer.com',
    'music.apple.com', 'tv.apple.com', 'paramountplus.com',
];

function combina() {
    return false;
}

function hostDe(url) {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
}

function ipPrivado(ip) {
    if (ip === '::1' || ip === '0.0.0.0') return true;
    if (ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
    const m = ip.match(/^172\.(\d+)\./);
    if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
    const baixo = ip.toLowerCase();
    return baixo.startsWith('fc') || baixo.startsWith('fd') || baixo.startsWith('fe80:');
}

async function validarUrl(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error('Link inválido.');
    }
    if (!/^https?:$/i.test(parsed.protocol)) {
        throw new Error('Só links http ou https são aceitos.');
    }

    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
        throw new Error('Este endereço não pode ser baixado.');
    }
    if (DRM.some(d => host === d || host.endsWith(`.${d}`))) {
        throw new Error('Este site protege o conteúdo e não pode ser baixado.');
    }

    const enderecos = await dns.lookup(host, { all: true });
    if (!enderecos.length || enderecos.some(a => ipPrivado(a.address))) {
        throw new Error('Este endereço não pode ser baixado.');
    }
    return parsed;
}

function argsBase() {
    const logado = fs.existsSync(COOKIES);
    return [
        '-m', 'yt_dlp',
        '--no-warnings',
        '--no-playlist',
        '--ffmpeg-location', caminhoFfmpeg() || 'ffmpeg',
        ...(logado ? ['--cookies', COOKIES] : []),
    ];
}

function tamanhoDe(bytes) {
    const n = Number(bytes);
    if (!n) return '?';
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function alturaDe(f) {
    if (f.height) return Number(f.height);
    const m = String(f.resolution || '').match(/(\d+)x(\d+)/);
    return m ? Number(m[2]) : null;
}

function ehAudio(f) {
    return f.vcodec === 'none' || f.resolution === 'audio only' || (!alturaDe(f) && f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none'));
}

function ehVideo(f) {
    if (ehAudio(f)) return false;
    return !!(alturaDe(f) || (f.vcodec && f.vcodec !== 'none') || (f.resolution && f.resolution !== 'audio only'));
}

function limparSessoes() {
    const agora = Date.now();
    for (const [id, sessao] of SESSOES) {
        if (agora - sessao.criado > VALIDADE_MS) SESSOES.delete(id);
    }
}

function guardarSessao(dados) {
    limparSessoes();
    const id = crypto.randomBytes(12).toString('hex');
    SESSOES.set(id, { ...dados, criado: Date.now() });
    return id;
}

function formatosDe(video, sessaoId) {
    const lista = video.formats || [];
    const vistos = new Set();
    const formatos = [];

    const videos = lista
        .filter(ehVideo)
        .sort((a, b) => ((alturaDe(b) || 0) - (alturaDe(a) || 0)) || ((b.tbr || 0) - (a.tbr || 0)));

    for (const f of videos) {
        const altura = alturaDe(f) || 'best';
        if (vistos.has(altura) || vistos.size >= 6) continue;
        vistos.add(altura);
        const temAudio = f.acodec !== 'none';
        formatos.push({
            itag: altura,
            mimeType: 'video/mp4',
            qualidade: altura === 'best' ? 'Melhor qualidade' : `${altura}p`,
            tamanho: tamanhoDe(f.filesize || f.filesize_approx),
            temAudio,
            temVideo: true,
            ext: f.ext === 'webm' ? 'webm' : 'mp4',
            urlProxy: `/outros-stream?id=${sessaoId}&fmt=${altura}`,
        });
    }

    const temVideo = videos.length > 0 || (video.vcodec && video.vcodec !== 'none');
    if (!formatos.length && temVideo && (video.url || lista.length)) {
        formatos.push({
            itag: 'best',
            mimeType: 'video/mp4',
            qualidade: 'Melhor qualidade',
            tamanho: '?',
            temAudio: true,
            temVideo: true,
            ext: 'mp4',
            urlProxy: `/outros-stream?id=${sessaoId}&fmt=best`,
        });
    }

    const soAudio = lista.some(ehAudio) || video.vcodec === 'none' || !temVideo;
    if (soAudio) {
        formatos.push({
            itag: 'audio',
            mimeType: 'audio/mp4',
            qualidade: 'Áudio',
            tamanho: '?',
            temAudio: true,
            temVideo: false,
            ext: 'm4a',
            urlProxy: `/outros-stream?id=${sessaoId}&fmt=audio`,
        });
    }

    return formatos;
}

async function infoArquivo(url, parsed, { obrigatorio = true } = {}) {
    const resposta = await axios.get(url, {
        responseType: 'stream',
        timeout: 20000,
        maxRedirects: 5,
        headers: { 'User-Agent': 'Mozilla/5.0' },
        validateStatus: () => true,
    });
    resposta.data.destroy();

    const tipo = String(resposta.headers['content-type'] || '').toLowerCase();
    const pagina = tipo.includes('text/html') || tipo.includes('application/json') || tipo.includes('text/plain');
    if (resposta.status >= 400 || pagina || !tipo) {
        if (!obrigatorio) return null;
        throw new Error('Não achei vídeo nem arquivo neste link.');
    }

    const base = path.basename(parsed.pathname) || 'arquivo';
    const ext = path.extname(base).slice(1) || 'bin';
    const audio = tipo.startsWith('audio/');
    return {
        fonte: 'outros',
        titulo: base,
        autor: hostDe(url),
        thumbnail: '',
        formatos: [{
            itag: 'arquivo',
            mimeType: tipo || 'application/octet-stream',
            qualidade: 'Arquivo',
            tamanho: tamanhoDe(Number(resposta.headers['content-length'])),
            temAudio: audio,
            temVideo: !audio,
            ext,
            urlProxy: `/arquivo?url=${encodeURIComponent(url)}`,
        }],
        opcoesMerge: null,
    };
}

async function info(url) {
    const parsed = await validarUrl(url);

    const direto = await infoArquivo(url, parsed, { obrigatorio: false }).catch(() => null);
    if (direto) return direto;

    try {
        const { stdout } = await executar('python', [...argsBase(), '-J', url], {
            timeout: 60000,
            maxBuffer: 20 * 1024 * 1024,
        });
        const bruto = JSON.parse(stdout);
        const video = bruto.entries?.[0] || bruto;
        if (!video || video._type === 'playlist') {
            throw new Error('playlist');
        }
        if (String(video.extractor || '').toLowerCase() === 'generic' && !(video.formats || []).some(f => ehVideo(f) || ehAudio(f))) {
            throw new Error('generic');
        }

        const sessaoId = guardarSessao({
            url,
            titulo: video.title || video.description || 'Download',
        });
        const formatos = formatosDe(video, sessaoId);
        if (!formatos.length) throw new Error('sem formato');

        return {
            fonte: 'outros',
            titulo: String(video.title || video.description || 'Download').slice(0, 80),
            autor: video.uploader || video.channel || video.extractor_key || hostDe(url),
            thumbnail: video.thumbnail || '',
            formatos,
            opcoesMerge: null,
        };
    } catch (err) {
        console.error('[outros/yt-dlp]', err.stderr || err.message);
        try {
            return await infoArquivo(url, parsed);
        } catch {
            throw new Error('Não consegui ler este link. O site pode pedir login, bloquear o download ou não ter mídia.');
        }
    }
}

function seletor(fmt) {
    if (fmt === 'audio') return 'bestaudio/best';
    if (fmt === 'best') return 'bv*+ba/b';
    if (/^\d+$/.test(fmt)) return `bv*[height<=${fmt}]+ba/b[height<=${fmt}]/bv*+ba/b`;
    throw new Error('Formato inválido.');
}

async function stream(req, res) {
    const { id, fmt } = req.query;
    const sessao = SESSOES.get(id);
    if (!sessao) return res.status(404).json({ erro: 'Esta busca expirou. Cole o link de novo.' });

    await validarUrl(sessao.url);

    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'linkdrop-'));
    const saida = path.join(pasta, 'arquivo.%(ext)s');
    const audio = fmt === 'audio';

    try {
        await executar('python', [
            ...argsBase(),
            '-f', seletor(String(fmt || 'best')),
            ...(audio ? ['-x', '--audio-format', 'm4a'] : ['--merge-output-format', 'mp4']),
            '-o', saida,
            sessao.url,
        ], { timeout: 5 * 60 * 1000, maxBuffer: 10 * 1024 * 1024 });

        const arquivos = fs.readdirSync(pasta).filter(n => !n.endsWith('.part') && !n.endsWith('.ytdl'));
        if (!arquivos.length) throw new Error('O download não gerou arquivo.');

        const arquivo = path.join(pasta, arquivos[0]);
        const ext = path.extname(arquivos[0]).slice(1) || (audio ? 'm4a' : 'mp4');
        const nome = `${nomeSeguro(sessao.titulo) || 'download'}.${ext}`;

        res.download(arquivo, nome, () => {
            fs.rm(pasta, { recursive: true, force: true }, () => {});
        });
    } catch (err) {
        fs.rm(pasta, { recursive: true, force: true }, () => {});
        console.error('[outros-stream]', err.stderr || err.message);
        throw new Error('Não foi possível baixar este formato.');
    }
}

module.exports = { combina, info, stream };
