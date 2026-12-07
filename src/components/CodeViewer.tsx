import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { REQUIREMENTS_TXT } from '../lib/etlTemplate';

interface CodeViewerProps {
  scriptContent: string;
  onDownloadScript: () => void;
}

const SECTION_MARKERS = [
  { id: 'config', label: 'Configuración', match: '# CONFIGURACIÓN DE USUARIO' },
  { id: 'mod1', label: '01. Extracción MIVED', match: '# MÓDULO 1 - EXTRACCIÓN' },
  { id: 'mod2', label: '02. Limpieza Pandas', match: '# MÓDULO 2 - LIMPIEZA' },
  { id: 'mod3', label: '03. Deduplicación y Excel', match: '# MÓDULO 3 - DEDUPLICACIÓN' },
  { id: 'main', label: 'Orquestador', match: '# ORQUESTADOR PRINCIPAL' },
];

export function CodeViewer({ scriptContent, onDownloadScript }: CodeViewerProps) {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'script' | 'requirements'>('script');
  const codeScrollRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => scriptContent.split('\n'), [scriptContent]);

  const markerLineNumbers = useMemo(() => {
    const map: Record<string, number> = {};
    lines.forEach((line, idx) => {
      for (const m of SECTION_MARKERS) {
        if (line.includes(m.match) && map[m.id] === undefined) {
          map[m.id] = idx + 1;
        }
      }
    });
    return map;
  }, [lines]);

  const handleCopy = async () => {
    const text = activeTab === 'script' ? scriptContent : REQUIREMENTS_TXT;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadRequirements = () => {
    const blob = new Blob([REQUIREMENTS_TXT], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'requirements.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const scrollToLine = (lineNumber?: number) => {
    if (!lineNumber || !codeScrollRef.current) return;
    const lineHeight = 20;
    codeScrollRef.current.scrollTo({
      top: Math.max((lineNumber - 3) * lineHeight, 0),
      behavior: 'smooth',
    });
  };

  const displayedLines = activeTab === 'script' ? lines : REQUIREMENTS_TXT.trimEnd().split('\n');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Código Fuente de Producción
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Script completo en Python 3.11+ · {lines.length} líneas · Sin marcadores ni funciones incompletas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('script')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'script'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              etl_mived.py
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('requirements')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'requirements'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              requirements.txt
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copiado' : 'Copiar código'}
          </button>

          {activeTab === 'requirements' ? (
            <button
              type="button"
              onClick={handleDownloadRequirements}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar requirements.txt
            </button>
          ) : (
            <button
              type="button"
              onClick={onDownloadScript}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar etl_mived.py
            </button>
          )}
        </div>
      </div>

      {activeTab === 'script' && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <span className="text-xs font-medium text-slate-500">Saltar a sección:</span>
          {SECTION_MARKERS.map((marker) => (
            <button
              key={marker.id}
              type="button"
              onClick={() => scrollToLine(markerLineNumbers[marker.id])}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileCode2 className="h-3 w-3 text-slate-400" />
              <span>{marker.label}</span>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                L{markerLineNumbers[marker.id] ?? 1}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-400">
          <span className="font-mono">
            {activeTab === 'script' ? 'etl_mived.py' : 'requirements.txt'}
          </span>
          <span className="font-mono tabular-nums">
            {displayedLines.length} líneas · UTF-8
          </span>
        </div>

        <div
          ref={codeScrollRef}
          className="max-h-[640px] overflow-auto px-2 py-3 font-mono text-[12.5px] leading-[20px] text-slate-200"
        >
          <table className="w-full border-collapse">
            <tbody>
              {displayedLines.map((line, index) => (
                <tr key={index} className="hover:bg-slate-900/70">
                  <td className="w-12 select-none pr-4 text-right align-top font-mono text-[11px] tabular-nums text-slate-500">
                    {index + 1}
                  </td>
                  <td className="whitespace-pre pr-4 align-top text-slate-100">
                    {line || ' '}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
