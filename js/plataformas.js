window.LinkDrop = window.LinkDrop || {};

LinkDrop.plataformas = [
    {
        id: 'youtube',
        combina: (url) => /youtube\.com|youtu\.be/i.test(url),
    },
    {
        id: 'instagram',
        combina: (url) => /instagram\.com\/(reel|reels|p|tv)\//i.test(url),
    },
    {
        id: 'twitter',
        combina: (url) => /(?:x|twitter)\.com\/[^/]+\/status\/\d+/i.test(url),
    },
    {
        id: 'facebook',
        combina: (url) => /(?:facebook\.com|fb\.watch|fb\.com)\//i.test(url),
    },
    {
        id: 'tiktok',
        combina: (url) => /(?:tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)\//i.test(url),
    },
    {
        id: 'xvideos',
        combina: (url) => /xvideos\.com\/video/i.test(url),
    },
];

LinkDrop.plataformaDe = function plataformaDe(url) {
    return LinkDrop.plataformas.find(p => p.combina(url)) || null;
};
