const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');
const { nomeSeguro, hostPermitido, enviarStream } = require('./util');

const executar = promisify(execFile);
const COOKIES = path.join(__dirname, '..', 'cookies.txt');

function combina(url) {
    return /(?:x|twitter)\.com\/[^/]+\/status\/\d+/i.test(url);
}

function extrairTweetId(url) {
    const m = String(url).match(/(?:x|twitter)\.com\/[^/]+\/status\/(\d+)/i);
    return m ? m[1] : null;
}

function qualidadeTwitter(videoUrl, fallback) {
    const m = String(videoUrl).match(/\/(\d+)x(\d+)\//);
    return m ? `${m[2]}p` : fallback;
}

async function lerTweet(id) {
    let ultimo = null;
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
        const r = await axios.get(`https://api.fxtwitter.com/status/${id}`, {
            timeout: 20000,
            headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
            validateStatus: () => true,
        });
        if (r.status === 200 && r.data?.tweet) return r.data.tweet;
        ultimo = r;
        if (tentativa < 3) await new Promise(ok => setTimeout(ok, 700 * tentativa));
    }
    if (ultimo?.status === 404) {
        throw new Error('Este post do X não está público. Pode ser sensível, privado, apagado ou só abrir no aplicativo.');
    }
    throw new Error('Não foi possível ler este post do X agora. Tente de novo em alguns segundos.');
}

function urlProxy(videoUrl, nome) {
    return `/x-stream?url=${encodeURIComponent(videoUrl)}&nome=${encodeURIComponent(nome)}`;
}

// Plano B: yt-dlp. execFile não passa pelo terminal, então o link não vira comando.
async function infoComYtdlp(id) {
    const logado = fs.existsSync(COOKIES);
    const args = ['-m', 'yt_dlp', '-J', '--no-warnings', ...(logado ? ['--cookies', COOKIES] : []), `https://x.com/i/status/${id}`];

    let dados;
    try {
        const { stdout } = await executar('python', args, { timeout: 60000, maxBuffer: 10 * 1024 * 1024 });
        dados = JSON.parse(stdout);
    } catch (err) {
        console.error('[yt-dlp]', err.stderr || err.message);
        throw new Error(logado
            ? 'O X não liberou este vídeo, mesmo logado. O post pode ter sido apagado ou o cookies.txt venceu.'
            : 'O X esconde este post de quem não está logado (ou ele foi apagado). Se você consegue vê-lo na sua conta, salve o cookies.txt na pasta do projeto.');
    }

    const video = dados.entries?.[0] || dados;
    const lista = (video.formats || [])
        .filter(f => f.ext === 'mp4' && /^https?$/.test(f.protocol))
        .sort((a, b) => (b.tbr || 0) - (a.tbr || 0));
    if (!lista.length) throw new Error('Nenhum MP4 encontrado neste post');

    const nome = nomeSeguro(`${video.uploader_id || 'x'}_${id}`) || 'video_x';

    return {
        fonte: 'twitter',
        titulo: (video.description || video.title || 'Post do X').slice(0, 80),
        autor: video.uploader || video.uploader_id || 'X',
        thumbnail: video.thumbnail || '',
        formatos: lista.map((f, i) => ({
            itag: i,
            mimeType: 'video/mp4',
            qualidade: f.height ? `${f.height}p` : `versão ${i + 1}`,
            tamanho: '?',
            temAudio: true,
            temVideo: true,
            ext: 'mp4',
            urlProxy: urlProxy(f.url, nome),
        })),
        opcoesMerge: null,
    };
}

async function info(url) {
    const id = extrairTweetId(url);
    if (!id) throw new Error('Link do X/Twitter inválido');

    let tweet;
    try {
        tweet = await lerTweet(id);
    } catch {
        return infoComYtdlp(id);
    }
    const midias = tweet.media?.all || [];
    const videos = midias.filter(m => m.type === 'video' || m.type === 'gif');
    if (!videos.length) throw new Error('Este post não tem vídeo');

    const video = videos[0];
    const variantes = (video.formats || video.variants || [])
        .filter(v => (v.container === 'mp4' || v.content_type === 'video/mp4' || String(v.url || '').includes('.mp4')))
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

    const lista = variantes.length ? variantes : (video.url ? [{ url: video.url, bitrate: 0 }] : []);
    if (!lista.length) throw new Error('Nenhum MP4 encontrado neste post');

    const titulo = (tweet.text || 'Post do X').slice(0, 80);
    const autor = tweet.author?.name || tweet.author?.screen_name || 'X';
    const nome = nomeSeguro(`${tweet.author?.screen_name || 'x'}_${id}`) || 'video_x';

    const formatos = lista.map((v, i) => ({
        itag: i,
        mimeType: 'video/mp4',
        qualidade: qualidadeTwitter(v.url, video.height ? `${video.height}p` : `versão ${i + 1}`),
        tamanho: '?',
        temAudio: video.type !== 'gif',
        temVideo: true,
        ext: 'mp4',
        urlProxy: urlProxy(v.url, nome),
    }));

    return {
        fonte: 'twitter',
        titulo,
        autor,
        thumbnail: video.thumbnail_url || '',
        formatos,
        opcoesMerge: null,
    };
}

async function stream(req, res) {
    const { url, nome } = req.query;
    if (!url) return res.status(400).json({ erro: '"url" não fornecida' });

    const videoUrl = decodeURIComponent(url);
    if (!hostPermitido(videoUrl, /(^|\.)twimg\.com$/i)) {
        return res.status(400).json({ erro: 'URL de vídeo inválida' });
    }

    await enviarStream(res, videoUrl, {
        referer: 'https://x.com/',
        nome: nome || 'video_x',
    });
}

module.exports = { combina, info, stream };
