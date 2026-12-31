const axios = require('axios');
const { decodeHtml, nomeSeguro, hostPermitido, enviarStream } = require('./util');

function combina(url) {
    return /(?:facebook\.com|fb\.watch|fb\.com)\//i.test(url);
}

function decodeFb(s) {
    return decodeHtml(String(s || ''))
        .replace(/\\u0025/g, '%')
        .replace(/\\u0026/g, '&')
        .replace(/\\\//g, '/');
}

function pegarCampoFb(html, chave) {
    const m = html.match(new RegExp(`"${chave}":"(.*?)"`))
        || html.match(new RegExp(`${chave}:"(.*?)"`));
    return m ? decodeFb(m[1]) : null;
}

async function info(url) {
    const bot = await axios.get(url, {
        headers: {
            'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
            Accept: 'text/html',
        },
        timeout: 20000,
        maxRedirects: 10,
        validateStatus: () => true,
    });

    const htmlBot = String(bot.data || '');
    const finalUrl = bot.request?.res?.responseUrl || url;
    const canonical = String(finalUrl).split('?')[0];

    const embed = await axios.get(
        `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonical)}`,
        {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
                Accept: 'text/html',
            },
            timeout: 20000,
            validateStatus: () => true,
        }
    );

    const htmlEmbed = String(embed.data || '');
    const hd = pegarCampoFb(htmlEmbed, 'hd_src');
    const sd = pegarCampoFb(htmlEmbed, 'sd_src');

    let fallback = null;
    if (!hd && !sd) {
        const mobile = await axios.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
                Accept: 'text/html',
            },
            timeout: 20000,
            maxRedirects: 10,
            validateStatus: () => true,
        });
        fallback = decodeFb((String(mobile.data).match(/property="og:video(?::secure_url)?" content="([^"]+)"/) || [])[1]);
    }

    if (!hd && !sd && !fallback) {
        throw new Error('Não foi possível achar o vídeo (pode ser privado ou o link expirou)');
    }

    const tituloBruto = (htmlBot.match(/property="og:title" content="([^"]+)"/) || [])[1] || 'Vídeo do Facebook';
    const titulo = decodeHtml(tituloBruto).replace(/\s+on Reels$/i, '').trim();
    const autorMatch = decodeHtml(tituloBruto).match(/\|\s*([^|]+?)(?:\s+on Reels)?$/i);
    const autor = autorMatch ? autorMatch[1].trim() : 'Facebook';
    const thumbnail = decodeFb((htmlBot.match(/property="og:image" content="([^"]+)"/) || [])[1] || '');
    const nome = nomeSeguro(autor) || 'facebook';

    const formatos = [];
    if (hd) {
        formatos.push({
            itag: 'hd', mimeType: 'video/mp4', qualidade: 'HD', tamanho: '?',
            temAudio: true, temVideo: true, ext: 'mp4',
            urlProxy: `/fb-stream?url=${encodeURIComponent(hd)}&nome=${encodeURIComponent(nome + '_HD')}`,
        });
    }
    if (sd) {
        formatos.push({
            itag: 'sd', mimeType: 'video/mp4', qualidade: 'SD', tamanho: '?',
            temAudio: true, temVideo: true, ext: 'mp4',
            urlProxy: `/fb-stream?url=${encodeURIComponent(sd)}&nome=${encodeURIComponent(nome + '_SD')}`,
        });
    }
    if (!formatos.length && fallback) {
        formatos.push({
            itag: 'sd', mimeType: 'video/mp4', qualidade: 'SD', tamanho: '?',
            temAudio: true, temVideo: true, ext: 'mp4',
            urlProxy: `/fb-stream?url=${encodeURIComponent(fallback)}&nome=${encodeURIComponent(nome)}`,
        });
    }

    return {
        fonte: 'facebook',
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
    if (!hostPermitido(videoUrl, /(^|\.)(fbcdn\.net|facebook\.com|fbsbx\.com)$/i)) {
        return res.status(400).json({ erro: 'URL de vídeo inválida' });
    }

    await enviarStream(res, videoUrl, {
        referer: 'https://www.facebook.com/',
        nome: nome || 'facebook',
    });
}

module.exports = { combina, info, stream };
