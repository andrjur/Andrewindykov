const html = `<p>Вашим дуалом (типом с идеальной соционической совместимостью) является <b>ЭСИ (Драйзер)</b> — Этико-сенсорный интроверт.</p><p>В таких отношениях партнеры отлично дополняют друг друга:<ul><li><b>ЛИЭ (Джек Лондон)</b> обеспечивает стратегическое видение, деловую логику и оптимизм.</li><li><b>ЭСИ (Драйзер)</b> берет на себя заботу о надежности отношений, этических нормах и практической защите пространства (волевая сенсорика).</li></ul></p>`;

function stripHtml(html) {
    if (!html) return '';
    let text = html;
    text = text.replace(/<p[^>]*>/gi, '');
    text = text.replace(/<\/p>/gi, '\n\n');
    text = text.replace(/<br\s*\/?>/gi, '\n');
    text = text.replace(/<li[^>]*>/gi, '• ');
    text = text.replace(/<\/li>/gi, '\n');
    text = text.replace(/<ul[^>]*>/gi, '');
    text = text.replace(/<\/ul>/gi, '\n');
    text = text.replace(/<ol[^>]*>/gi, '');
    text = text.replace(/<\/ol>/gi, '\n');
    text = text.replace(/<b[^>]*>(.*?)<\/b>/gi, '$1');
    text = text.replace(/<strong[^>]*>(.*?)<\/strong>/gi, '$1');
    text = text.replace(/<i[^>]*>(.*?)<\/i>/gi, '$1');
    text = text.replace(/<em[^>]*>(.*?)<\/em>/gi, '$1');
    text = text.replace(/<[^>]+>/g, '');
    text = text.replace(/[ \t]+/g, ' ');
    text = text.replace(/\n{3,}/g, '\n\n');
    text = text.replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'");
    return text.trim();
}

console.log(stripHtml(html));
