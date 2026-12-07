import { Code2, Download, FileSpreadsheet, Layers, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ArchitectureView } from './components/ArchitectureView';
import { CodeViewer } from './components/CodeViewer';
import { ConfigPanel } from './components/ConfigPanel';
import { CsvValidator } from './components/CsvValidator';
import { buildPythonScript, DEFAULT_ETL_CONFIG, EtlConfig } from './lib/etlTemplate';

type ActiveSection = 'code' | 'validator' | 'config' | 'architecture';

const NAV_ITEMS: { id: ActiveSection; label: string; breadcrumb: string; icon: typeof Code2 }[] = [
  { id: 'code', label: 'Código Fuente', breadcrumb: 'etl_mived.py', icon: Code2 },
  { id: 'validator', label: 'Validador CSV Local', breadcrumb: 'Simulador ETL', icon: FileSpreadsheet },
  { id: 'config', label: 'Configuración B2B', breadcrumb: 'Parámetros de Usuario', icon: SlidersHorizontal },
  { id: 'architecture', label: 'Arquitectura ETL', breadcrumb: 'Especificación Técnica', icon: Layers },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('code');
  const [config, setConfig] = useState<EtlConfig>(DEFAULT_ETL_CONFIG);

  const pythonScript = useMemo(() => buildPythonScript(config), [config]);

  const activeNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];

  const handleDownloadScript = () => {
    const blob = new Blob([pythonScript], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'etl_mived.py';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-6">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            MIVED ETL Studio
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-4" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
          <div className="font-medium text-slate-700">Filtros Activos</div>
          <div className="mt-1.5 space-y-1 font-mono tabular-nums">
            <div className="flex justify-between">
              <span>MIN_METROS</span>
              <span className="text-slate-900">{config.minMetros} m²</span>
            </div>
            <div className="flex justify-between">
              <span>AÑO_MINIMO</span>
              <span className="text-slate-900">{config.anioMinimo}</span>
            </div>
            <div className="flex justify-between">
              <span>REINTENTOS</span>
              <span className="text-slate-900">{config.maxReintentos}x</span>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-6">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="font-semibold text-slate-900 whitespace-nowrap lg:hidden">
              MIVED ETL Studio
            </span>
            <span className="text-slate-300 lg:hidden">/</span>
            <span className="hidden text-slate-500 whitespace-nowrap lg:inline">
              Pipeline RD
            </span>
            <span className="hidden text-slate-300 lg:inline">/</span>
            <span className="truncate font-medium text-slate-900">
              {activeNav.breadcrumb}
            </span>
          </div>

          <button
            type="button"
            onClick={handleDownloadScript}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar etl_mived.py
          </button>
        </header>

        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                item.id === activeSection
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            {activeSection === 'code' && (
              <CodeViewer scriptContent={pythonScript} onDownloadScript={handleDownloadScript} />
            )}
            {activeSection === 'validator' && <CsvValidator config={config} />}
            {activeSection === 'config' && (
              <ConfigPanel
                config={config}
                onChange={setConfig}
                onOpenCode={() => setActiveSection('code')}
              />
            )}
            {activeSection === 'architecture' && <ArchitectureView />}
          </div>
        </main>
      </div>
    </div>
  );
}
