import { Download, RotateCcw, Search, Upload } from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { runCsvSimulation, SAMPLE_MIVED_CSV } from '../lib/csvSimulator';
import { EtlConfig } from '../lib/etlTemplate';

interface CsvValidatorProps {
  config: EtlConfig;
}

export function CsvValidator({ config }: CsvValidatorProps) {
  const [csvContent, setCsvContent] = useState<string>(SAMPLE_MIVED_CSV);
  const [fileName, setFileName] = useState<string>('licencias_mived_2025_muestra.csv');
  const [activeSheet, setActiveSheet] = useState<'ranking' | 'proyectos' | 'log'>('ranking');
  const [searchTerm, setSearchTerm] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resultado = useMemo(
    () => runCsvSimulation(csvContent, fileName, config),
    [csvContent, fileName, config],
  );

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvContent(reader.result);
        setFileName(file.name);
      }
    };
    reader.readAsText(file);
  };

  const handleResetSample = () => {
    setCsvContent(SAMPLE_MIVED_CSV);
    setFileName('licencias_mived_2025_muestra.csv');
    setSearchTerm('');
  };

  const filteredRanking = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return resultado.ranking;
    return resultado.ranking.filter(
      (r) =>
        r.empresaConstructora.toLowerCase().includes(q) ||
        r.provinciasActivas.toLowerCase().includes(q) ||
        r.tiposObra.toLowerCase().includes(q),
    );
  }, [resultado.ranking, searchTerm]);

  const filteredProyectos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return resultado.proyectos;
    return resultado.proyectos.filter(
      (p) =>
        p.propietarioConstructora.toLowerCase().includes(q) ||
        p.provincia.toLowerCase().includes(q) ||
        p.municipio.toLowerCase().includes(q) ||
        p.tipoObra.toLowerCase().includes(q),
    );
  }, [resultado.proyectos, searchTerm]);

  const handleExportCsv = () => {
    const headers = [
      'Posicion',
      'Empresa_Constructora',
      'Cantidad_Proyectos',
      'Total_Metros_Cuadrados',
      'Promedio_Metros_Proyecto',
      'Monto_Total_Inversion',
      'Provincias_Activas',
      'Ultima_Licencia',
    ];
    const lines = [
      headers.join(','),
      ...resultado.ranking.map((r) =>
        [
          r.posicion,
          `"${r.empresaConstructora.replace(/"/g, '""')}"`,
          r.cantidadProyectos,
          r.totalMetrosCuadrados.toFixed(2),
          r.promedioMetrosProyecto.toFixed(2),
          r.montoTotalInversion.toFixed(2),
          `"${r.provinciasActivas.replace(/"/g, '""')}"`,
          r.ultimaLicencia,
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Ranking_Constructoras_MIVED.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatMoney = (val: number) =>
    `RD$ ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const formatMeters = (val: number) =>
    `${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Validador y Simulador ETL Local
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Archivo activo: <span className="font-mono text-xs text-slate-800">{fileName}</span>
            <span className="mx-2 text-slate-300">·</span>
            <span>MIN_METROS &ge; {config.minMetros} m²</span>
            <span className="mx-2 text-slate-300">·</span>
            <span>AÑO_MINIMO &ge; {config.anioMinimo}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Cargar CSV de datos.gob.do
          </button>
          <button
            type="button"
            onClick={handleResetSample}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Cargar muestra MIVED
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={resultado.ranking.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar Ranking CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0">
        <div className="p-4">
          <div className="text-xs text-slate-500">Filas brutas leídas</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {resultado.metricas.filasBrutas}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Proyectos B2B filtrados</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {resultado.metricas.proyectosFinales}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Constructoras activas</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sky-700">
            {resultado.metricas.constructorasActivas}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Duplicados / Anomalías</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {resultado.metricas.duplicadosEliminados} / {resultado.metricas.anomaliasNumericas}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveSheet('ranking')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeSheet === 'ranking'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ranking_Constructoras ({resultado.ranking.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSheet('proyectos')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeSheet === 'proyectos'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Proyectos_Filtrados ({resultado.proyectos.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSheet('log')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeSheet === 'log'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            proceso.log ({resultado.logs.length})
          </button>
        </div>

        {activeSheet !== 'log' && (
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar constructora, provincia u obra..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
            />
          </div>
        )}
      </div>

      {activeSheet === 'ranking' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          {filteredRanking.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                No hay constructoras que coincidan con los filtros activos
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Reduce MIN_METROS o AÑO_MINIMO en Configuración o limpia el buscador.
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold text-center">#</th>
                  <th className="px-4 py-2.5 font-semibold">Empresa Constructora</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Proyectos</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Total m²</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Monto Total Inversión</th>
                  <th className="px-4 py-2.5 font-semibold">Provincias Activas</th>
                  <th className="px-4 py-2.5 font-semibold text-center">Última Licencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRanking.map((row) => (
                  <tr key={row.posicion} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2.5 text-center font-mono tabular-nums text-slate-500">
                      {row.posicion}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {row.empresaConstructora}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {row.cantidadProyectos}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-medium tabular-nums text-slate-900">
                      {formatMeters(row.totalMetrosCuadrados)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {formatMoney(row.montoTotalInversion)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{row.provinciasActivas}</td>
                    <td className="px-4 py-2.5 text-center font-mono tabular-nums text-slate-500">
                      {row.ultimaLicencia}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeSheet === 'proyectos' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          {filteredProyectos.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                No hay proyectos individuales para mostrar
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Verifica los umbrales de filtro o carga un nuevo archivo CSV.
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold">Licencia</th>
                  <th className="px-4 py-2.5 font-semibold text-center">Fecha</th>
                  <th className="px-4 py-2.5 font-semibold">Propietario / Constructora</th>
                  <th className="px-4 py-2.5 font-semibold">Tipo de Obra</th>
                  <th className="px-4 py-2.5 font-semibold">Provincia · Municipio</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Metros²</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Monto Inversión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProyectos.map((proj, idx) => (
                  <tr key={`${proj.codigoLicencia}-${idx}`} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                      {proj.codigoLicencia || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {proj.fechaEmision || String(proj.anio)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {proj.propietarioConstructora}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{proj.tipoObra}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {proj.provincia} · {proj.municipio}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-medium tabular-nums text-slate-900 whitespace-nowrap">
                      {formatMeters(proj.metrosCuadrados)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatMoney(proj.montoInversion)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeSheet === 'log' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
          <div className="border-b border-slate-800 px-4 py-2.5 font-mono text-xs text-slate-400">
            Traza de auditoría equivalente a {config.archivoLog}
          </div>
          <pre className="max-h-96 overflow-auto p-4 font-mono text-xs leading-6 text-slate-200">
            {resultado.logs.join('\n')}
          </pre>
        </div>
      )}
    </div>
  );
}
