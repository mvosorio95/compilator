export function ArchitectureView() {
  const modules = [
    {
      index: '01. Extracción MIVED (Datos Abiertos RD)',
      subtitle: 'API CKAN + Scraping BeautifulSoup con tolerancia a fallos',
      points: [
        'Consulta primaria a la API CKAN oficial (package_show?id=licencias-emitidas) ordenando los recursos por fecha de modificación más reciente.',
        'Respaldo automático mediante BeautifulSoup sobre el HTML del portal si la API no devuelve enlaces tabulares.',
        'Validación estricta de estado HTTP 200, verificación de Content-Type para descartar páginas de error HTML y reintentos exponenciales (hasta 3 veces) ante timeouts o errores 5xx.',
        'Almacenamiento organizado en /data_raw con nombres sanitizados y soporte offline si no hay conexión.',
      ],
    },
    {
      index: '02. Limpieza y Normalización (Pandas)',
      subtitle: 'Resiliencia de codificación, mapeo heterogéneo y filtros B2B',
      points: [
        'Lectura inteligente de CSV probando utf-8-sig, utf-8, cp1252, latin-1 e iso-8859-1, más autodetección de delimitadores (, ; \\t |) con csv.Sniffer.',
        'Lectura multi-hoja de archivos Excel (.xlsx/.xls) con detección automática de fila de encabezado cuando existen títulos institucionales superiores.',
        'Limpieza numérica de Metros Cuadrados y Monto de Inversión: remueve símbolos (RD$, US$, DOP, m²) y unifica separadores decimales anglosajones y latinos.',
        'Filtro de negocio configurable: descarta registros anteriores a AÑO_MINIMO, menores a MIN_METROS y obras no relevantes (demoliciones, letreros, verjas).',
      ],
    },
    {
      index: '03. Deduplicación, Ranking y Excel',
      subtitle: 'Consolidación por constructora y formato ejecutivo openpyxl',
      points: [
        'Eliminación de licencias duplicadas entre cortes mensuales mediante código de licencia o clave compuesta normalizada.',
        'Agrupación inteligente por empresa unificando variantes societarias (S.R.L., SRL, S.A., SAS, C. por A.) y sumando volumen total de m² y montos de inversión.',
        'Exportación a Constructoras_MIVED_Activas.xlsx con dos pestañas: Proyectos_Filtrados y Ranking_Constructoras.',
        'Formato profesional en openpyxl: encabezados Slate en negrita, paneles congelados, autofiltro activo, formato RD$ y m², y ancho de columnas autoajustado.',
      ],
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Arquitectura del Pipeline ETL
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Diseño modular en Python orientado a producción, trazabilidad en{' '}
          <code className="font-mono text-xs text-slate-800">proceso.log</code> y prospección B2B.
        </p>
      </div>

      <div className="space-y-4">
        {modules.map((mod) => (
          <section key={mod.index} className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">{mod.index}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{mod.subtitle}</p>
            <ul className="mt-4 space-y-2 text-sm text-slate-700">
              {mod.points.map((pt, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="font-mono text-xs text-sky-700 tabular-nums">
                    0{i + 1}.
                  </span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
