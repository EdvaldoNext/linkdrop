window.LinkDrop = window.LinkDrop || {};

LinkDrop.atualizarStatusServidor = function atualizarStatusServidor(online) {
    const elStatus = document.getElementById('statusServidor');
    elStatus.classList.toggle('ok', online);
    elStatus.classList.toggle('off', !online);
    elStatus.textContent = online ? 'Servidor online' : 'Servidor offline';
};

LinkDrop.verificarServidor = async function verificarServidor() {
    try {
        const res = await fetch(LinkDrop.SERVIDOR + '/saude', { signal: AbortSignal.timeout(2000) });
        return res.ok;
    } catch {
        return false;
    }
};

LinkDrop.mostrarInstrucoes = function mostrarInstrucoes() {
    document.getElementById('resultado').innerHTML = `
        <div class="servidor-off">
            <strong>Servidor local não encontrado em localhost:3000</strong><br><br>
            Para usar o LinkDrop, abra um terminal na pasta do projeto e rode:<br><br>
            <code>npm install</code><br>
            <code>node server.js</code><br><br>
            Depois clique em <strong>Buscar</strong> novamente.
        </div>`;
};

LinkDrop.buscarFormatos = async function buscarFormatos(url) {
    LinkDrop.setStatus('Buscando dados do vídeo...');
    document.getElementById('resultado').innerHTML = '';

    const res = await fetch(`${LinkDrop.SERVIDOR}/info?url=${encodeURIComponent(url)}`);
    const data = await res.json();
    if (!res.ok || data.erro) throw new Error(data.erro || `HTTP ${res.status}`);
    return data;
};

function criarLinhaQualidade({ titulo, detalhe, principal, onClick }) {
    const linha = LinkDrop.el('div', { cls: 'qualidade' + (principal ? ' principal' : '') });
    const textos = LinkDrop.el('div');
    textos.appendChild(LinkDrop.el('strong', { text: titulo }));
    textos.appendChild(LinkDrop.el('span', { text: detalhe }));
    const btn = LinkDrop.el('button', { cls: 'btn-baixar', text: 'Baixar' });
    btn.type = 'button';
    btn.addEventListener('click', () => onClick(btn));
    linha.appendChild(textos);
    linha.appendChild(btn);
    return linha;
}

LinkDrop.renderizarFormatos = function renderizarFormatos(data) {
    const div = document.getElementById('resultado');
    const card = LinkDrop.el('div', { cls: 'card' });
    const preview = LinkDrop.el('div', { cls: 'preview' });

    if (data.thumbnail) {
        const img = LinkDrop.el('img');
        img.src = data.thumbnail;
        img.alt = data.titulo || 'Prévia do vídeo';
        preview.appendChild(img);
    } else {
        preview.appendChild(LinkDrop.el('div', { cls: 'preview-vazia' }));
    }

    const info = LinkDrop.el('div', { cls: 'info' });
    info.appendChild(LinkDrop.el('h3', { text: data.titulo || 'Vídeo' }));
    info.appendChild(LinkDrop.el('p', { cls: 'autor', text: data.autor || 'Autor desconhecido' }));

    if (!data.formatos || data.formatos.length === 0) {
        info.appendChild(LinkDrop.el('p', { cls: 'autor', text: 'Nenhum stream disponível.' }));
        card.appendChild(preview);
        card.appendChild(info);
        div.appendChild(card);
        return;
    }

    const arquivos = data.formatos.filter(f => f.qualidade === 'Arquivo');
    const midias = data.formatos.filter(f => f.qualidade !== 'Arquivo');
    const completos = midias.filter(f => f.temVideo && f.temAudio);
    const videos = midias.filter(f => f.temVideo && !f.temAudio);
    const audios = midias.filter(f => f.temAudio && !f.temVideo);
    const temVideo = (data.opcoesMerge && data.opcoesMerge.length) || completos.length || videos.length || arquivos.length;
    const temAudio = audios.length > 0;

    const abas = LinkDrop.el('div', { cls: 'abas' });
    const listaVideo = LinkDrop.el('div', { cls: 'lista' + (temVideo ? ' ativa' : '') });
    const listaAudio = LinkDrop.el('div', { cls: 'lista' + (!temVideo && temAudio ? ' ativa' : '') });

    function ativarAba(qual) {
        [...abas.children].forEach(b => b.classList.toggle('ativa', b.dataset.aba === qual));
        listaVideo.classList.toggle('ativa', qual === 'video');
        listaAudio.classList.toggle('ativa', qual === 'audio');
    }

    if (temVideo) {
        const soArquivo = arquivos.length && !completos.length && !videos.length && !(data.opcoesMerge && data.opcoesMerge.length);
        const abaVideo = LinkDrop.el('button', { cls: 'aba ativa', text: soArquivo ? 'Arquivo' : 'Vídeo' });
        abaVideo.type = 'button';
        abaVideo.dataset.aba = 'video';
        abaVideo.addEventListener('click', () => ativarAba('video'));
        abas.appendChild(abaVideo);
    }
    if (temAudio) {
        const abaAudio = LinkDrop.el('button', { cls: 'aba' + (!temVideo ? ' ativa' : ''), text: 'Áudio' });
        abaAudio.type = 'button';
        abaAudio.dataset.aba = 'audio';
        abaAudio.addEventListener('click', () => ativarAba('audio'));
        abas.appendChild(abaAudio);
    }
    if (abas.children.length) info.appendChild(abas);

    if (data.opcoesMerge && data.opcoesMerge.length) {
        listaVideo.appendChild(LinkDrop.el('p', { cls: 'secao', text: 'Vídeo + áudio' }));
        data.opcoesMerge.forEach((op, i) => {
            listaVideo.appendChild(criarLinhaQualidade({
                titulo: op.qualidade,
                detalhe: `~${op.tamanhoAprox} · MP4`,
                principal: i === 0,
                onClick: (btn) => LinkDrop.baixarYoutubeMerge(op.urlMerge, op.qualidade, btn),
            }));
        });
        listaVideo.appendChild(LinkDrop.el('p', {
            cls: 'nota',
            text: 'O servidor une vídeo e áudio. O download começa em alguns segundos.',
        }));
    }

    function preencherLista(alvo, titulo, lista) {
        if (!lista.length) return;
        alvo.appendChild(LinkDrop.el('p', { cls: 'secao', text: titulo }));
        lista.forEach(f => {
            alvo.appendChild(criarLinhaQualidade({
                titulo: f.qualidade,
                detalhe: `${f.tamanho} · .${f.ext}`,
                principal: false,
                onClick: (btn) => LinkDrop.baixarFormato(f.urlProxy, f.qualidade, btn),
            }));
        });
    }

    preencherLista(listaVideo, 'Arquivo', arquivos);
    preencherLista(listaVideo, 'Vídeo completo', completos);
    preencherLista(listaVideo, 'Só vídeo', videos);
    preencherLista(listaAudio, 'Só áudio', audios);

    if (temVideo) info.appendChild(listaVideo);
    if (temAudio) info.appendChild(listaAudio);

    card.appendChild(preview);
    card.appendChild(info);
    div.appendChild(card);
};
