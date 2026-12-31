const ffmpeg = require('fluent-ffmpeg');

let caminho = null;
let tentou = false;

function caminhoFfmpeg() {
    if (tentou) return caminho;
    tentou = true;
    try {
        caminho = require('@ffmpeg-installer/ffmpeg').path;
        ffmpeg.setFfmpegPath(caminho);
    } catch (err) {
        console.error('[ffmpeg]', err && err.message ? err.message : err);
        caminho = null;
    }
    return caminho;
}

function garantirFfmpeg() {
    const atual = caminhoFfmpeg();
    if (!atual) throw new Error('FFmpeg não está disponível neste servidor.');
    return atual;
}

module.exports = { caminhoFfmpeg, garantirFfmpeg };
