const axios = require('axios');
const { decodeHtml, nomeSeguro, hostPermitido, enviarStream } = require('./util');

const UA_BOT = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

function combina(url) {
    return /instagram\.com\/(reel|reels|p|tv)\//i.test(url);
}

function extrairShortcode(url) {
    const m = String(url).match(/instagram\.com\/(?:reel|reels|p|tv)\/([^/?#]+)/i);
    return m ? m[1] : null;
}

function decodeIg(s) {
    return String(s).replace(/\\u0026/g, '&').replace(/\\\//g, '/');
}

function extrairArrayJson(html, chave) {
    const start = html.indexOf(`"${chave}":`);
    if (start === -1) return null;
    const arrStart = html.indexOf('[', start);
    if (arrStart === -1) return null;

    let depth = 0;
    for (let i = arrStart; i < html.length; i++) {
        if (html[i] === '[') depth++;
        if (html[i] === ']') {
            depth--;
            if (depth === 0) {
                try { return JSON.parse(html.slice(arrStart, i + 1)); }
                catch { return null; }
            }
        }
    }
    return null;
}

async function postDisponivel(shortcode) {
    const r = await axios.get(
        `https://www.instagram.com/api/v1/oembed/?url=${encodeURIComponent(`https://www.instagram.com/reel/${shortcode}/`)}`,
        {
            timeout: 15000,
            headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
            validateStatus: () => true,
        }
    );
    return r.status === 200 && r.data && r.data.media_id;
}

async function lerPagina(caminho) {
    const pagina = await axios.get(`https://www.instagram.com/${caminho}`, {
        headers: {
            'User-Agent': UA_BOT,
            Accept: 'text/html',
            'Accept-Language': 'en-US,en;q=0.9',
        },
        timeout: 20000,
        validateStatus: () => true,
    });
    return String(pagina.data || '');
}

function extrairVideoUrl(html) {
    const og = html.match(/property="og:video(?::secure_url)?" content="([^"]+)"/);
    if (og) return decodeHtml(og[1]);
    const direto = html.match(/"video_url":"([^"]+)"/);
    if (direto) return decodeIg(direto[1]);
    return null;
}

async function info(url) {
    const shortcode = extrairShortcode(url);
    if (!shortcode) throw new Error('Link do Instagram inválido');

    const paginas = [
        `reel/${shortcode}/`,
        `p/${shortcode}/`,
        `tv/${shortcode}/`,
        `reel/${shortcode}/embed/captioned/`,
        `p/${shortcode}/embed/captioned/`,
    ];

    let html = '';
    let versoes = null;
    let videoDireto = null;
    for (const caminho of paginas) {
        html = await lerPagina(caminho);
        versoes = extrairArrayJson(html, 'video_versions');
        if (versoes && versoes.length) break;
        videoDireto = extrairVideoUrl(html);
        if (videoDireto) break;
    }

    if ((!versoes || !versoes.length) && !videoDireto) {
        const disponivel = await postDisponivel(shortcode);
        if (!disponivel) {
            throw new Error('Este post não está disponível no Instagram. O link pode estar quebrado, removido ou privado.');
        }
        throw new Error('Este post não tem vídeo público (pode ser só imagem ou estar privado).');
    }

    if ((!versoes || !versoes.length) && videoDireto) {
        versoes = [{ url: videoDireto, type: 0 }];
    }

    const tituloBruto = (html.match(/property="og:title" content="([^"]+)"/) || [])[1] || 'Reel do Instagram';
    const thumbnail = decodeHtml((html.match(/property="og:image" content="([^"]+)"/) || [])[1] || '');
    const autorMatch = tituloBruto.match(/^(.+?) on Instagram/i);
    const titulo = decodeHtml(tituloBruto).replace(/\s+on Instagram:.*$/i, '').trim();
    const autor = autorMatch ? decodeHtml(autorMatch[1]) : 'Instagram';

    const formatos = versoes
        .filter(v => v.url)
        .map((v, i) => {
            const videoUrl = decodeIg(v.url);
            return {
                itag: v.type || i,
                mimeType: 'video/mp4',
                qualidade: v.height ? `${v.height}p` : `versão ${i + 1}`,
                tamanho: '?',
                temAudio: true,
                temVideo: true,
                ext: 'mp4',
                urlProxy: `/ig-stream?url=${encodeURIComponent(videoUrl)}&nome=${encodeURIComponent(nomeSeguro(titulo) || 'reel')}`,
            };
        });

    return {
        fonte: 'instagram',
        titulo,
        autor,
        thumbnail,
        formatos,
        opcoesMerge: null,
    };
}

async function stream(req, res) {
    const { url, nome } = req.query;
    if (!url) return res.status(400).json({ erro: '"url" não fornecida' });

    const videoUrl = decodeURIComponent(url);
    if (!hostPermitido(videoUrl, /(^|\.)((cdninstagram|fbcdn)\.net)$/i)) {
        return res.status(400).json({ erro: 'URL de vídeo inválida' });
    }

    await enviarStream(res, videoUrl, {
        referer: 'https://www.instagram.com/',
        nome: nome || 'reel',
    });
}

module.exports = { combina, info, stream };
