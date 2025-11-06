// Normalização melhor será feita após confirmarmos o shape do JSON.
// Aqui fazemos uma extração best-effort por campos comuns (nome do município, UF, data e total de ovos).

export function toMunicipioCounts(rows = []) {
  const seen = new Set();
  const agg = new Map();
  for (const r of rows) {
    const nome = r.municipality || r.municipio || r.city || r.nome || null;
    const uf = r.state_code || r.state || r.uf || null;
    const data_ref = r.date || r.data || r.data_ref || r.date_collect || null;
    const ovos = Number(r.eggs || r.ovos || r.ovos_total || r.total || 0) || 0;
    if (!nome || !uf || !data_ref) continue;
    const cid = r.counting_id || r.id || null;
    if (cid) {
      const keyDup = String(cid);
      if (seen.has(keyDup)) continue;
      seen.add(keyDup);
    }
    const k = `${String(nome)}|${String(uf)}|${String(data_ref).slice(0, 10)}`;
    const cur = agg.get(k) || 0;
    agg.set(k, cur + ovos);
  }
  const out = [];
  for (const [k, sum] of agg.entries()) {
    const [nome_municipio, uf, data_ref] = k.split("|");
    out.push({ nome_municipio, uf, data_ref, ovos_total: sum });
  }
  return out;
}
