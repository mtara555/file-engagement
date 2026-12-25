/* Rapport PDF — engagements VALIDÉS : détail par magasin, total par région, total enseigne, graphiques et statistiques.
   Indépendant des filtres de la page (toutes régions, validés uniquement). Bibliothèques : jsPDF + jspdf-autotable. */
const fmN = (n, d = 0) => nf(n, d).replace(/[\u202F\u00A0]/g, ' ');   // espace normale : la police PDF ne gère pas l'espace fine
const NAVY = [13, 27, 75], PAL = ['#0D1B4B', '#2E7D32', '#F9A825', '#C62828', '#1565C0', '#6A1B9A', '#00838F', '#EF6C00', '#558B2F'];

function chartImg(cfg, w = 560, h = 340) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cfg.options = { ...(cfg.options || {}), animation: false, responsive: false, devicePixelRatio: 2 };
  cfg.plugins = [{ id: 'bg', beforeDraw: c => { c.ctx.save(); c.ctx.fillStyle = '#fff'; c.ctx.fillRect(0, 0, c.width, c.height); c.ctx.restore(); } }];
  const ch = new Chart(cv, cfg), url = cv.toDataURL('image/png'); ch.destroy(); return url;
}

function exportPdf() {
  return withBusy('b-pdf', 'Génération…', async () => {
    try {
      if (!window.jspdf?.jsPDF) return toast('Bibliothèque PDF non chargée (connexion requise)', 'err');
      const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      if (typeof doc.autoTable !== 'function') return toast('Module tableau PDF non chargé (connexion requise)', 'err');
      const c = camps.find(x => x.id === $('s-camp').value), date = new Date().toLocaleDateString('fr-FR');
      const ls = lignes.filter(l => l.statut_eng === 'engage');
      if (!ls.length) return toast('Aucun engagement validé pour cette campagne', 'err');

      /* ---- agrégats ---- */
      const per = {}; ls.forEach(l => { const p = per[l.magasin_id] ||= { colis: 0, qte: 0, val: 0, n: 0 }; p.colis += l.colis; p.qte += l.qte; p.val += Number(l.valeur); p.n++; });
      const regs = {};
      suiviAll.forEach(s => {
        const rid = magReg[s.magasin_id] ?? 0, r = regs[rid] ||= { nom: regNom[rid] || 'Sans région', eng: [], non: [], total: 0 };
        r.total++; if (s.statut === 'engage') r.eng.push({ ...s, ...(per[s.magasin_id] || { colis: 0, qte: 0, val: 0, n: 0 }) }); else r.non.push(s.nom);
      });
      const sum = (a, k) => a.reduce((t, x) => t + x[k], 0);
      const R = Object.values(regs).map(r => ({ ...r, colis: sum(r.eng, 'colis'), qte: sum(r.eng, 'qte'), val: sum(r.eng, 'val') })).sort((a, b) => b.val - a.val);
      const hasBud = suiviAll.some(s => s.budget != null);   // budgets par magasin (sql/25)
      const nbDep = suiviAll.filter(s => s.budget != null && (per[s.magasin_id]?.val || 0) > Number(s.budget)).length, budTot = suiviAll.reduce((t, s) => t + Number(s.budget || 0), 0);
      const T = { mags: suiviAll.length, eng: R.reduce((t, r) => t + r.eng.length, 0), colis: sum(R, 'colis'), qte: sum(R, 'qte'), val: sum(R, 'val') };
      const allEng = R.flatMap(r => r.eng).sort((a, b) => b.val - a.val), best = allEng[0];
      const pc = v => T.val ? (100 * v / T.val).toFixed(1).replace('.', ',') + ' %' : '-';
      const head = (t, y) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(t, 14, y); doc.setTextColor(0); };
      const tbl = o => doc.autoTable({ margin: { left: 14, right: 14 }, styles: { fontSize: 8, cellPadding: 1.6 }, headStyles: { fillColor: NAVY }, footStyles: { fillColor: [226, 232, 240], textColor: 20 }, showFoot: 'lastPage', didParseCell: d => { const h = (o.columnStyles || {})[d.column.index]?.halign; if (h && d.section !== 'body') d.cell.styles.halign = h; }, ...o });

      /* ---- page 1 : titre, statistiques, synthèse par région ---- */
      doc.setFillColor(...NAVY); doc.rect(0, 0, 210, 26, 'F'); doc.setTextColor(255);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.text('Rapport des engagements validés', 14, 12);
      doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.text(`${c.code} - ${c.libelle}`, 14, 19); doc.text(`Généré le ${date}`, 196, 19, { align: 'right' }); doc.setTextColor(0);
      const kp = [['Magasins engagés', `${T.eng} / ${T.mags}`], ['Taux d\'engagement', (T.mags ? Math.round(100 * T.eng / T.mags) : 0) + ' %'], ['Colis', fmN(T.colis)], ['Quantité (unités)', fmN(T.qte)],
        ['Valeur d\'achat (DH)', fmN(T.val, 2)], hasBud ? ['Budget total / dépassements', fmN(budTot) + ' DH / ' + nbDep] : ['Valeur moyenne / magasin', fmN(T.eng ? T.val / T.eng : 0, 2) + ' DH']];
      kp.forEach(([l, v], i) => { const x = 14 + (i % 3) * 61, y = 32 + Math.floor(i / 3) * 20; doc.setFillColor(244, 246, 252); doc.roundedRect(x, y, 58, 17, 2, 2, 'F');
        doc.setFontSize(8); doc.setTextColor(90, 98, 117); doc.text(l, x + 3, y + 6); doc.setFontSize(12); doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY); doc.text(v, x + 3, y + 13); doc.setFont('helvetica', 'normal'); });
      doc.setTextColor(0); doc.setFontSize(9);
      if (best) doc.text(`Plus fort engagement : ${best.nom} (${fmN(best.val, 2)} DH) - ${R.length} région(s) - ${T.mags - T.eng} magasin(s) sans engagement validé.`, 14, 77);
      head('Synthèse par région', 86);
      tbl({ startY: 89, head: [['Région', 'Magasins engagés', 'Colis', 'Quantité', 'Valeur DH', '% du total']],
        body: R.map(r => [r.nom, `${r.eng.length} / ${r.total}`, fmN(r.colis), fmN(r.qte), fmN(r.val, 2), pc(r.val)]),
        foot: [['TOTAL ENSEIGNE', `${T.eng} / ${T.mags}`, fmN(T.colis), fmN(T.qte), fmN(T.val, 2), '100 %']],
        columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } } });

      /* ---- page 2 : graphiques ---- */
      doc.addPage(); head('Graphiques', 18);
      const ar = Object.fromEntries(arts.map(a => [a.id, a.rayon_id])), vr = {};
      ls.forEach(l => { const k = ar[l.article_id] ? (rayName[ar[l.article_id]] || 'Autre') : 'Sans rayon'; vr[k] = (vr[k] || 0) + Number(l.valeur); });
      const tr = Object.entries(vr).sort((a, b) => b[1] - a[1]), top = tr.slice(0, 8), oth = tr.slice(8).reduce((t, x) => t + x[1], 0); if (oth) top.push(['Autres', oth]);
      const stN = s => suiviAll.filter(x => x.statut === s).length, tm = allEng.slice(0, 12);
      const bar = (labels, data, col) => ({ type: 'bar', data: { labels, datasets: [{ data: data.map(Math.round), backgroundColor: col }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
      const ag0 = {}; ls.forEach(l => ag0[l.article_id] = (ag0[l.article_id] || 0) + Number(l.valeur));
      const am0 = Object.fromEntries(arts.map(a => [a.id, a.designation])), ta0 = Object.entries(ag0).sort((a, b) => b[1] - a[1]).slice(0, 10);
      const imgs = [['Valeur d\'achat par région (DH)', bar(R.map(r => r.nom), R.map(r => r.val), '#0D1B4B')],
        ['Statut des magasins', { type: 'doughnut', data: { labels: ['Validé', 'Soumis', 'Brouillon', 'Rejeté', 'Non commencé'], datasets: [{ data: [stN('engage'), stN('soumis'), stN('brouillon'), stN('rejete'), stN('non_commence')], backgroundColor: ['#2E7D32', '#1565C0', '#F9A825', '#C62828', '#B0B7C3'] }] }, options: { plugins: { legend: { position: 'bottom' } } } }],
        ['Top magasins par valeur (DH)', bar(tm.map(m => m.nom), tm.map(m => m.val), '#2E7D32')],
        ['Valeur par rayon (DH)', { type: 'doughnut', data: { labels: top.map(x => x[0]), datasets: [{ data: top.map(x => Math.round(x[1])), backgroundColor: top.map((_, i) => PAL[i % PAL.length]) }] }, options: { plugins: { legend: { position: 'bottom' } } } }],
        ['Colis par région', bar(R.map(r => r.nom), R.map(r => r.colis), '#1565C0')],
        ['Top 10 articles par valeur (DH)', bar(ta0.map(([id]) => String(am0[id] || '').slice(0, 26)), ta0.map(x => x[1]), '#F9A825')]];
      imgs.forEach(([t, cfg], i) => { const x = 14 + (i % 2) * 94, y = 24 + Math.floor(i / 2) * 82; doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.text(t, x, y); doc.addImage(chartImg(cfg), 'PNG', x, y + 2, 88, 53.5); });

      /* ---- détail par région / magasin ---- */
      doc.addPage(); let y = 18; head('Détail par région et par magasin (engagements validés)', y); y += 4;
      R.forEach(r => {
        if (!r.eng.length) return;
        if (y > 245) { doc.addPage(); y = 18; }
        doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.text(`${r.nom}  -  ${r.eng.length} / ${r.total} magasins engagés`, 14, y + 6);
        tbl({ startY: y + 8, head: [['Magasin', 'Code', 'Validé le', 'Articles', 'Colis', 'Quantité', 'Valeur DH', ...(hasBud ? ['Budget DH', 'Reste DH'] : [])]],
          body: [...r.eng].sort((a, b) => b.val - a.val).map(m => [m.nom, m.code || '', m.engage_le ? new Date(m.engage_le).toLocaleDateString('fr-FR') : '-', m.n, fmN(m.colis), fmN(m.qte), fmN(m.val, 2), ...(hasBud ? [m.budget == null ? '-' : fmN(m.budget, 2), m.budget == null ? '-' : (m.val > Number(m.budget) ? 'DEPASSE ' : '') + fmN(Number(m.budget) - m.val, 2)] : [])]),
          foot: [[`TOTAL ${r.nom}`, '', '', '', fmN(r.colis), fmN(r.qte), fmN(r.val, 2), ...(hasBud ? ['', ''] : [])]],
          columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' } } });
        y = doc.lastAutoTable.finalY + 3;
        if (r.non.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(7.5); doc.setTextColor(120);
          const t = doc.splitTextToSize('Sans engagement validé : ' + r.non.join(', '), 182); doc.text(t, 14, y + 2); y += 2 + t.length * 3.4; doc.setTextColor(0); doc.setFont('helvetica', 'normal'); }
        const rou = r.eng.map(m => [m.nom, (engDet[m.magasin_id] || {}).motif_reouverture]).filter(x => x[1]);   // B.3 : motif de réouverture quand il existe
        if (rou.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(7.5); doc.setTextColor(120);
          const t = doc.splitTextToSize('Rouverts puis revalides - motif : ' + rou.map(([n, m]) => n + ' (' + String(m).slice(0, 80) + ')').join(' ; '), 182); doc.text(t, 14, y + 2); y += 2 + t.length * 3.4; doc.setTextColor(0); doc.setFont('helvetica', 'normal'); }
        y += 6;
      });
      if (y > 235) { doc.addPage(); y = 18; }
      doc.setFillColor(...NAVY); doc.roundedRect(14, y, 182, 16, 2, 2, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
      doc.text(`TOTAL GÉNÉRAL ENSEIGNE : ${fmN(T.val, 2)} DH`, 18, y + 7); doc.setFontSize(8.5); doc.setFont('helvetica', 'normal');
      doc.text(`${T.eng} magasins engagés - ${fmN(T.colis)} colis - ${fmN(T.qte)} unités`, 18, y + 12.5); doc.setTextColor(0);

      /* ---- top articles ---- */
      const ag = {}; ls.forEach(l => { const a = ag[l.article_id] ||= { n: 0, colis: 0, qte: 0, val: 0 }; a.n++; a.colis += l.colis; a.qte += l.qte; a.val += Number(l.valeur); });
      const am = Object.fromEntries(arts.map(a => [a.id, a])), ta = Object.entries(ag).sort((a, b) => b[1].val - a[1].val).slice(0, 20);
      doc.addPage(); head('Top 20 articles par valeur', 18);
      const pvx = v => v == null ? '-' : fmN(v, 2), pcx = v => v == null ? '-' : fmN(v, 1) + ' %';   // PV et marges
      tbl({ startY: 21, styles: { fontSize: 7, cellPadding: 1.2 }, head: [['EAN / code', 'Désignation', 'Mag.', 'Colis', 'Qté', 'Valeur DH', 'PV', '%MGE', 'PV promo', 'N %MGE']],
        body: ta.map(([id, g]) => { const a = am[id] || {}; return [a.gencode || a.code_interne || '', String(a.designation || '').slice(0, 40), g.n, fmN(g.colis), fmN(g.qte), fmN(g.val, 2), pvx(a.pv), pcx(a.mge), pvx(a.pv_promo), pcx(a.mge_nette)]; }),
        columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } } });

      const N = doc.getNumberOfPages();
      for (let i = 1; i <= N; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(130);
        doc.text(`Engagements validés - ${c.code} - généré le ${date}`, 14, 290); doc.text(`Page ${i} / ${N}`, 196, 290, { align: 'right' }); }
      doc.save(`Rapport_Engagements_${String(c.code).replace(/[^A-Za-z0-9_-]/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`);
      toast('Rapport PDF généré', 'ok');
    } catch (e) { toast('Génération du PDF impossible : ' + humanError(e, 'rapport pdf'), 'err'); }
  });
}
