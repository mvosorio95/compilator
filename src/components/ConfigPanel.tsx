import { Check, Copy, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_ETL_CONFIG, EtlConfig } from '../lib/etlTemplate';

interface ConfigPanelProps {
  config: EtlConfig;
  onChange: (next: EtlConfig) => void;
  onOpenCode: () => void;
}

export function ConfigPanel({ config, onChange, onOpenCode }: ConfigPanelProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [exclusionInput, setExclusionInput] = useState(config.palabrasExcluir.join(', '));

  const cliCommand = 'python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt && python etl_mived.py';

  const handleCopyCli = async () => {
    await navigator.clipboard.writeText(cliCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const handleReset = () => {
    onChange(DEFAULT_ETL_CONFIG);
    setExclusionInput(DEFAULT_ETL_CONFIG.palabrasExcluir.join(', '));
  };

  const updateExclusion = (val: string) => {
    setExclusionInput(val);
    const parsed = val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onChange({ ...config, palabrasExcluir: parsed });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Configuración de Usuario
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ajusta los parámetros B2B y de red. Los cambios actualizan en vivo la cabecera de{' '}
            <code className="font-mono text-xs text-slate-800">etl_mived.py</code>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar valores
          </button>
          <button
            type="button"
            onClick={onOpenCode}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-800 whitespace-nowrap shrink-0"
          >
            Ver script actualizado
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Filtros de Negocio B2B
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Criterios mínimos para descartar remodelaciones menores y obras antiguas.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="minMetros" className="block text-xs font-medium text-slate-700">
                MIN_METROS (m²)
              </label>
              <input
                id="minMetros"
                type="number"
                min={0}
                step={50}
                value={config.minMetros}
                onChange={(e) =>
                  onChange({ ...config, minMetros: Math.max(0, Number(e.target.value) || 0) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="anioMinimo" className="block text-xs font-medium text-slate-700">
                AÑO_MINIMO
              </label>
              <input
                id="anioMinimo"
                type="number"
                min={2015}
                max={2030}
                value={config.anioMinimo}
                onChange={(e) =>
                  onChange({ ...config, anioMinimo: Math.max(2015, Number(e.target.value) || 2025) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="palabrasExcluir" className="block text-xs font-medium text-slate-700">
                PALABRAS_EXCLUIR_OBRA (separadas por coma)
              </label>
              <input
                id="palabrasExcluir"
                type="text"
                value={exclusionInput}
                onChange={(e) => updateExclusion(e.target.value)}
                placeholder="demolicion, letrero, valla"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Red, Reintentos y Salidas
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Control de resiliencia HTTP y nombres de carpetas/archivos locales.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="maxReintentos" className="block text-xs font-medium text-slate-700">
                MAX_REINTENTOS
              </label>
              <input
                id="maxReintentos"
                type="number"
                min={1}
                max={10}
                value={config.maxReintentos}
                onChange={(e) =>
                  onChange({ ...config, maxReintentos: Math.max(1, Number(e.target.value) || 3) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="timeoutSeg" className="block text-xs font-medium text-slate-700">
                TIMEOUT_SEGUNDOS
              </label>
              <input
                id="timeoutSeg"
                type="number"
                min={5}
                max={120}
                value={config.timeoutSegundos}
                onChange={(e) =>
                  onChange({ ...config, timeoutSegundos: Math.max(5, Number(e.target.value) || 30) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="soloRecientes" className="block text-xs font-medium text-slate-700">
                SOLO_MAS_RECIENTES
              </label>
              <input
                id="soloRecientes"
                type="number"
                min={1}
                placeholder="Todos"
                value={config.soloMasRecientes ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  onChange({
                    ...config,
                    soloMasRecientes: raw === '' ? null : Math.max(1, Number(raw) || 1),
                  });
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="carpetaRaw" className="block text-xs font-medium text-slate-700">
                CARPETA_RAW
              </label>
              <input
                id="carpetaRaw"
                type="text"
                value={config.carpetaRaw}
                onChange={(e) => onChange({ ...config, carpetaRaw: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="archivoSalida" className="block text-xs font-medium text-slate-700">
                ARCHIVO_SALIDA
              </label>
              <input
                id="archivoSalida"
                type="text"
                value={config.archivoSalida}
                onChange={(e) => onChange({ ...config, archivoSalida: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="archivoLog" className="block text-xs font-medium text-slate-700">
                ARCHIVO_LOG
              </label>
              <input
                id="archivoLog"
                type="text"
                value={config.archivoLog}
                onChange={(e) => onChange({ ...config, archivoLog: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ejecución en Terminal (Producción)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Instala las dependencias oficiales y ejecuta el pipeline ETL completo en entorno virtual.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyCli}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            {copiedCmd ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedCmd ? 'Comando copiado' : 'Copiar comando'}
          </button>
        </div>

        <pre className="mt-4 overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-xs text-slate-100">
          {cliCommand}
        </pre>
      </section>
    </div>
  );
}
