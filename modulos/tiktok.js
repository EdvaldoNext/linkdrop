const axios = require('axios');
const { nomeSeguro, cookiesDe, enviarStream } = require('./util');

const TIKTOK_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function combina(url) {
    return /(?:tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)\//i.test(url);
}

function itemTikTok(html) {
    const m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)<\/script>/s);
    if (!m) return null;
    const data = JSON.parse(m[1]);
    const scope = data.__DEFAULT_SCOPE__ || {};
    return scope['webapp.video-detail']?.itemInfo?.itemStruct
        || scope['webapp.reflow.video.detail']?.itemInfo?.itemStruct
        || null;
}

async function paginaTikTok(url) {
    const r = await axios.get(url, {
        headers: { 'User-Agent': TIKTOK_UA, Accept: 'text/html' },
        timeout: 20000,
        maxRedirects: 10,
    });
    const item = itemTikTok(String(r.data));
    if (!item?.video) throw new Error('Não foi possível ler este vídeo do TikTok (pode ser privado)');
    return { item, cookies: cookiesDe(r) };
}

async function info(url) {
    const { item } = await paginaTikTok(url);
    const video = item.video;
    const titulo = (item.desc || 'Vídeo do TikTok').slice(0, 80);
    const autor = item.author?.nickname || item.author?.uniqueId || 'TikTok';
    const nome = nomeSeguro(item.author?.uniqueId || 'tiktok') || 'tiktok';

    const formatos = [];
    if (video.playAddr) {
        formatos.push({
            itag: 'play', mimeType: 'video/mp4', qualidade: 'Sem marca d\'água', tamanho: '?',
            temAudio: true, temVideo: true, ext: 'mp4',
            urlProxy: `/tt-stream?src=${encodeURIComponent(url)}&tipo=play&nome=${encodeURIComponent(nome)}`,
        });
    }
    if (video.downloadAddr && video.downloadAddr !== video.playAddr) {
        formatos.push({
            itag: 'download', mimeType: 'video/mp4', qualidade: 'Com marca d\'água', tamanho: '?',
            temAudio: true, temVideo: true, ext: 'mp4',
            urlProxy: `/tt-stream?src=${encodeURIComponent(url)}&tipo=download&nome=${encodeURIComponent(nome + '_wm')}`,
        });
    }
    if (!formatos.length) throw new Error('Este post do TikTok não tem vídeo');

    return {
        fonte: 'tiktok',
        titulo,
        autor,
        thumbnail: video.cover || video.originCover || '',
        formatos,
        opcoesMerge: null,
    };
}

async function stream(req, res) {
    const { src, tipo, nome } = req.query;
    if (!src) return res.status(400).json({ erro: '"src" não fornecida' });

    const paginaUrl = decodeURIComponent(src);
    if (!combina(paginaUrl)) {
        return res.status(400).json({ erro: 'URL do TikTok inválida' });
    }

    const { item, cookies } = await paginaTikTok(paginaUrl);
    const videoUrl = tipo === 'download'
        ? (item.video.downloadAddr || item.video.playAddr)
        : (item.video.playAddr || item.video.downloadAddr);

    if (!videoUrl) return res.status(404).json({ erro: 'Vídeo não encontrado' });

    await enviarStream(res, videoUrl, {
        ua: TIKTOK_UA,
        referer: 'https://www.tiktok.com/',
        cookies,
        nome: nome || 'tiktok',
    });
}

module.exports = { combina, info, stream };
