import { EtlConfig } from './etlTemplate';

export interface ProyectoNormalizado {
  codigoLicencia: string;
  fechaEmision: string;
  anio: number;
  propietarioConstructora: string;
  empresaNorm: string;
  tipoObra: string;
  provincia: string;
  municipio: string;
  metrosCuadrados: number;
  montoInversion: number;
  archivoOrigen: string;
}

export interface RankingConstructora {
  posicion: number;
  empresaConstructora: string;
  cantidadProyectos: number;
  totalMetrosCuadrados: number;
  promedioMetrosProyecto: number;
  montoTotalInversion: number;
  provinciasActivas: string;
  tiposObra: string;
  ultimaLicencia: string;
}

export interface SimulacionResultado {
  proyectos: ProyectoNormalizado[];
  ranking: RankingConstructora[];
  logs: string[];
  metricas: {
    filasBrutas: number;
    descartadasAnio: number;
    descartadasMetros: number;
    descartadasExclusion: number;
    anomaliasNumericas: number;
    duplicadosEliminados: number;
    proyectosFinales: number;
    constructorasActivas: number;
  };
}

export const SAMPLE_MIVED_CSV = `No. Licencia;Fecha de Emisión;Propietario / Constructora;Tipo de Obra;Provincia;Municipio;Metros Cuadrados (m²);Monto de Inversión
LIC-2025-0104;14/02/2025;Constructora Bisonó & Asociados, S.R.L.;Torre Residencial 14 Niveles;Distrito Nacional;Santo Domingo de Guzmán;"4,850.00 m²";"RD$ 245,000,000.00"
LIC-2025-0105;19/02/2025;Grupo Terrazas del Caribe, S.A.;Plaza Comercial y Oficinas;Santiago;Santiago de los Caballeros;"3,120.50 m²";"RD$ 168,500,000.00"
LIC-2025-0108;03/03/2025;Ingeniería Civil Cibao S.R.L.;Nave Industrial Logística;La Vega;Concepción de La Vega;"2,400.00";"RD$ 94,200,000"
LIC-2025-0112;11/03/2025;Juan Pérez Ramírez;Vivienda Unifamiliar 1 Nivel;San Cristóbal;San Cristóbal;"185.00 m²";"RD$ 4,800,000.00"
LIC-2024-0891;22/11/2024;Constructora Bisonó & Asociados S.R.L.;Edificio Corporativo Piantini;Distrito Nacional;Santo Domingo de Guzmán;"6,200.00 m²";"RD$ 310,000,000.00"
LIC-2025-0119;28/03/2025;Constructora Bisonó & Asociados SRL;Complejo Habitacional Prado Oriental;Santo Domingo;Santo Domingo Este;"7,450.00 m²";"RD$ 352,800,000.00"
LIC-2025-0119;28/03/2025;Constructora Bisonó & Asociados SRL;Complejo Habitacional Prado Oriental;Santo Domingo;Santo Domingo Este;"7,450.00 m²";"RD$ 352,800,000.00"
LIC-2025-0124;04/04/2025;Desarrolladora Punta Cana Resort, S.A.S.;Hotel Boutique 48 Habitaciones;La Altagracia;Higüey;"5,980.00 m²";"RD$ 412,000,000.00"
LIC-2025-0131;17/04/2025;Inversiones del Este, C. por A.;Muro Perimetral y Garita;La Romana;La Romana;"620.00 m²";"RD$ 3,200,000.00"
LIC-2025-0137;29/04/2025;Grupo Terrazas del Caribe SA;Condominio Los Álamos II;Santiago;Santiago de los Caballeros;"2,150.00 m²";"RD$ 108,400,000.00"
LIC-2025-0142;08/05/2025;Ingeniería & Proyectos del Sur, E.I.R.L.;Centro Médico Diagnóstico;Peravia;Baní;"1,340.00 m²";"RD$ 76,500,000.00"
LIC-2025-0148;15/05/2025;María Altagracia Díaz;Remodelación Apartamento;Distrito Nacional;Santo Domingo de Guzmán;"95.00 m²";"RD$ 1,950,000.00"
LIC-2025-0155;02/06/2025;Constructora Atlántica RD, S.R.L.;Almacén Refrigerado Puerto Plata;Puerto Plata;San Felipe de Puerto Plata;"1,890.00 m²";"RD$ 88,900,000.00"
LIC-2025-0161;18/06/2025;Desarrolladora Punta Cana Resort SAS;Villas Turísticas Fase II;La Altagracia;Verón Punta Cana;"3,410.00 m²";"RD$ 215,000,000.00"
LIC-2025-0169;09/07/2025;Constructora Valles del Norte, S.R.L.;Residencial Las Colinas;Espaillat;Moca;"N/D";"RD$ 42,000,000.00"
`;

function stripAccents(str: string): string {
  return str.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeColKey(col: string): string {
  return stripAccents(col)
    .toLowerCase()
    .trim()
    .replace(/²/g, '2')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function mapCanonicalColumn(key: string): string | null {
  if (/(no_licencia|num_licencia|numero_licencia|codigo_licencia|expediente|codigo|licencia_no)/.test(key)) {
    return 'Codigo_Licencia';
  }
  if (/(fecha_emision|fecha_de_emision|fecha_aprobacion|fecha_licencia|fecha_registro|fecha)/.test(key)) {
    return 'Fecha_Emision';
  }
  if (['anio', 'ano', 'year', 'periodo'].includes(key)) {
    return 'Anio';
  }
  if (
    /(propietario_constructora|constructora|constructor|empresa|razon_social|solicitante|propietario|ingeniero|responsable|promotor|titular|beneficiario|contratista|adjudicatario)/.test(
      key,
    )
  ) {
    return 'Propietario_Constructora';
  }
  if (/(tipo_de_obra|tipo_obra|tipo_proyecto|tipo_construccion|categoria_obra|uso_obra|tipo|clasificacion|destino)/.test(key)) {
    return 'Tipo_Obra';
  }
  if (key.includes('provincia') || key === 'prov') {
    return 'Provincia';
  }
  if (/(municipio|distrito_municipal|demarcacion|localidad|ciudad)/.test(key)) {
    return 'Municipio';
  }
  if (/(metros_cuadrados|metro_cuadrado|m2|area_construccion|area_total|superficie|metros|area)/.test(key)) {
    return 'Metros_Cuadrados';
  }
  if (/(monto_de_inversion|monto_inversion|inversion|monto_obra|presupuesto|valor_obra|monto|costo_estimado|costo)/.test(key)) {
    return 'Monto_Inversion';
  }
  return null;
}

export function cleanNumericValue(raw: string): number | null {
  const cleanedRaw = raw.trim();
  if (!cleanedRaw || /^(nan|none|null|n\/a|na|n\/d|-|--)$/i.test(cleanedRaw)) {
    return null;
  }

  let text = cleanedRaw
    .replace(/\u00a0/g, '')
    .replace(/\s+/g, '')
    .replace(/(rd\$|us\$|dop|usd|m2|m²|mts2|mts|\$|€)/gi, '')
    .replace(/[^0-9,.-]/g, '');

  if (!text || text === '-' || text === '.' || text === ',') return null;

  const hasComma = text.includes(',');
  const hasDot = text.includes('.');

  if (hasComma && hasDot) {
    if (text.lastIndexOf(',') > text.lastIndexOf('.')) {
      text = text.replace(/\./g, '').replace(',', '.');
    } else {
      text = text.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = text.split(',');
    if (parts.length === 2 && (parts[1].length === 1 || parts[1].length === 2)) {
      text = text.replace(',', '.');
    } else {
      text = text.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = text.split('.');
    if (parts.length > 2) {
      text = text.replace(/\./g, '');
    }
  }

  const num = Number(text);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function normalizeCompanyKey(name: string): string {
  let text = stripAccents(name).toUpperCase().trim().replace(/\s+/g, ' ');
  text = text.replace(/\bS\s*\.?\s*R\s*\.?\s*L\s*\.?\b/g, 'SRL');
  text = text.replace(/\bS\s*\.?\s*A\s*\.?\s*S\s*\.?\b/g, 'SAS');
  text = text.replace(/\bS\s*\.?\s*A\s*\.?\b/g, 'SA');
  text = text.replace(/\bE\s*\.?\s*I\s*\.?\s*R\s*\.?\s*L\s*\.?\b/g, 'EIRL');
  text = text.replace(/\bC\s*\.?\s*(?:POR|X)\s*A\s*\.?\b/g, 'CXA');
  text = text.replace(/[.,;:"'()]+/g, ' ').replace(/\s+/g, ' ').trim();
  return text;
}

function parseDateIsoAndYear(raw: string): { iso: string; year: number | null } {
  const txt = raw.trim();
  if (!txt) return { iso: '', year: null };

  const isoMatch = txt.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return { iso: `${y}-${m}-${d}`, year: y };
  }

  const dmyMatch = txt.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    const y = Number(dmyMatch[3]);
    return { iso: `${y}-${m}-${d}`, year: y };
  }

  const yearOnly = txt.match(/\b(20[0-3]\d)\b/);
  if (yearOnly) {
    return { iso: txt, year: Number(yearOnly[1]) };
  }
  return { iso: '', year: null };
}

function detectDelimiter(sample: string): string {
  const firstLine = sample.split(/\r?\n/)[0] ?? '';
  const candidates = [';', ',', '\t', '|'];
  let best = ',';
  let bestCount = -1;
  for (const delim of candidates) {
    const count = firstLine.split(delim).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return best;
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && next === '\n') i++;
        row.push(field.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

export function runCsvSimulation(
  csvText: string,
  fileName: string,
  config: EtlConfig,
): SimulacionResultado {
  const logs: string[] = [];
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const addLog = (level: 'INFO' | 'WARNING', fn: string, msg: string) => {
    logs.push(`${now} | ${level.padEnd(8)} | ${fn} | ${msg}`);
  };

  addLog('INFO', 'ejecutar_pipeline', `Parámetros activos: MIN_METROS=${config.minMetros.toFixed(2)} | AÑO_MINIMO=${config.anioMinimo}`);

  const delimiter = detectDelimiter(csvText);
  const parsedRows = parseCsvRows(csvText, delimiter);
  if (parsedRows.length < 2) {
    addLog('WARNING', 'leer_archivo_tabular', `El archivo ${fileName} no contiene filas suficientes.`);
    return {
      proyectos: [],
      ranking: [],
      logs,
      metricas: {
        filasBrutas: 0,
        descartadasAnio: 0,
        descartadasMetros: 0,
        descartadasExclusion: 0,
        anomaliasNumericas: 0,
        duplicadosEliminados: 0,
        proyectosFinales: 0,
        constructorasActivas: 0,
      },
    };
  }

  const headers = parsedRows[0];
  const dataRows = parsedRows.slice(1);
  addLog('INFO', 'leer_archivo_tabular', `CSV leído con éxito (${fileName} | sep=${JSON.stringify(delimiter)} | filas=${dataRows.length})`);

  const colMap: Record<string, number> = {};
  headers.forEach((h, idx) => {
    const canonical = mapCanonicalColumn(normalizeColKey(h));
    if (canonical && colMap[canonical] === undefined) {
      colMap[canonical] = idx;
    }
  });
  addLog('INFO', 'estandarizar_columnas', `Columnas mapeadas: ${Object.keys(colMap).join(', ')}`);

  const getCell = (row: string[], canonical: string) => {
    const idx = colMap[canonical];
    return idx !== undefined ? (row[idx] ?? '').trim() : '';
  };

  let anomaliasNumericas = 0;
  let descartadasAnio = 0;
  let descartadasMetros = 0;
  let descartadasExclusion = 0;

  const exclPatterns = config.palabrasExcluir
    .map((p) => stripAccents(p.toLowerCase().trim()))
    .filter(Boolean);

  const filtered: ProyectoNormalizado[] = [];

  for (const row of dataRows) {
    const empresa = getCell(row, 'Propietario_Constructora');
    if (!empresa) {
      anomaliasNumericas++;
      continue;
    }

    const metros = cleanNumericValue(getCell(row, 'Metros_Cuadrados'));
    if (metros === null) {
      anomaliasNumericas++;
    }

    const monto = cleanNumericValue(getCell(row, 'Monto_Inversion')) ?? 0;
    const { iso: fechaIso, year: parsedYear } = parseDateIsoAndYear(getCell(row, 'Fecha_Emision'));
    const colYearMatch = getCell(row, 'Anio').match(/\b(20[0-3]\d)\b/);
    const anio = parsedYear ?? (colYearMatch ? Number(colYearMatch[1]) : null);

    if (anio === null || anio < config.anioMinimo) {
      descartadasAnio++;
      continue;
    }

    if (metros === null || metros < config.minMetros) {
      descartadasMetros++;
      continue;
    }

    const tipoObra = getCell(row, 'Tipo_Obra') || 'Construcción General';
    const tipoNorm = stripAccents(tipoObra.toLowerCase());
    if (exclPatterns.some((pat) => tipoNorm.includes(pat))) {
      descartadasExclusion++;
      continue;
    }

    filtered.push({
      codigoLicencia: getCell(row, 'Codigo_Licencia'),
      fechaEmision: fechaIso,
      anio,
      propietarioConstructora: empresa.replace(/\s+/g, ' '),
      empresaNorm: normalizeCompanyKey(empresa),
      tipoObra,
      provincia: getCell(row, 'Provincia') || 'No Especificada',
      municipio: getCell(row, 'Municipio') || 'No Especificado',
      metrosCuadrados: metros,
      montoInversion: monto,
      archivoOrigen: fileName,
    });
  }

  if (anomaliasNumericas > 0) {
    addLog('WARNING', 'limpiar_y_filtrar', `Anomalía de datos: ${anomaliasNumericas} filas con m² nulo/no numérico o sin constructora.`);
  }
  addLog('INFO', 'limpiar_y_filtrar', `Filtro AÑO_MINIMO >= ${config.anioMinimo}: descartadas ${descartadasAnio} filas.`);
  addLog('INFO', 'limpiar_y_filtrar', `Filtro MIN_METROS >= ${config.minMetros.toFixed(2)} m²: descartadas ${descartadasMetros} filas.`);
  if (descartadasExclusion > 0) {
    addLog('INFO', 'limpiar_y_filtrar', `Filtro exclusión de obra menor: descartadas ${descartadasExclusion} filas.`);
  }

  // Deduplicación
  const seenKeys = new Set<string>();
  const deduped: ProyectoNormalizado[] = [];
  for (const item of filtered) {
    const key = item.codigoLicencia
      ? `${item.codigoLicencia}|${item.empresaNorm}`
      : `${item.empresaNorm}|${item.fechaEmision}|${item.provincia}|${item.municipio}|${item.tipoObra}|${item.metrosCuadrados}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      deduped.push(item);
    }
  }
  const duplicadosEliminados = filtered.length - deduped.length;
  deduped.sort((a, b) => b.anio - a.anio || b.fechaEmision.localeCompare(a.fechaEmision) || b.metrosCuadrados - a.metrosCuadrados);
  addLog('INFO', 'deduplicar_proyectos', `Deduplicación completada: ${duplicadosEliminados} duplicados removidos, ${deduped.length} proyectos únicos.`);

  // Ranking por constructora
  const groupMap = new Map<
    string,
    {
      names: Map<string, number>;
      count: number;
      totalM2: number;
      totalMonto: number;
      provs: Set<string>;
      tipos: Set<string>;
      maxFecha: string;
    }
  >();

  for (const p of deduped) {
    const existing = groupMap.get(p.empresaNorm) ?? {
      names: new Map<string, number>(),
      count: 0,
      totalM2: 0,
      totalMonto: 0,
      provs: new Set<string>(),
      tipos: new Set<string>(),
      maxFecha: '',
    };
    existing.names.set(p.propietarioConstructora, (existing.names.get(p.propietarioConstructora) ?? 0) + 1);
    existing.count += 1;
    existing.totalM2 += p.metrosCuadrados;
    existing.totalMonto += p.montoInversion;
    if (p.provincia !== 'No Especificada') existing.provs.add(p.provincia);
    if (p.tipoObra) existing.tipos.add(p.tipoObra);
    if (p.fechaEmision > existing.maxFecha) existing.maxFecha = p.fechaEmision;
    groupMap.set(p.empresaNorm, existing);
  }

  const rankingUnsorted = Array.from(groupMap.values()).map((g) => {
    let bestName = '';
    let bestCount = -1;
    g.names.forEach((c, n) => {
      if (c > bestCount) {
        bestCount = c;
        bestName = n;
      }
    });
    return {
      empresaConstructora: bestName,
      cantidadProyectos: g.count,
      totalMetrosCuadrados: g.totalM2,
      promedioMetrosProyecto: g.totalM2 / g.count,
      montoTotalInversion: g.totalMonto,
      provinciasActivas: Array.from(g.provs).join(', ') || 'No Especificada',
      tiposObra: Array.from(g.tipos).slice(0, 3).join(', '),
      ultimaLicencia: g.maxFecha || '—',
    };
  });

  rankingUnsorted.sort(
    (a, b) =>
      b.totalMetrosCuadrados - a.totalMetrosCuadrados ||
      b.cantidadProyectos - a.cantidadProyectos ||
      b.montoTotalInversion - a.montoTotalInversion,
  );

  const ranking: RankingConstructora[] = rankingUnsorted.map((item, idx) => ({
    posicion: idx + 1,
    ...item,
  }));

  addLog('INFO', 'generar_ranking', `Ranking generado con ${ranking.length} constructoras activas para prospección B2B.`);

  return {
    proyectos: deduped,
    ranking,
    logs,
    metricas: {
      filasBrutas: dataRows.length,
      descartadasAnio,
      descartadasMetros,
      descartadasExclusion,
      anomaliasNumericas,
      duplicadosEliminados,
      proyectosFinales: deduped.length,
      constructorasActivas: ranking.length,
    },
  };
}
