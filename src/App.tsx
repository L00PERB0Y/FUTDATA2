import React, { useState, useEffect, useRef } from 'react';
import { 
  Search, Shield, Activity, AlertTriangle, Target, 
  Flag, Users, Calendar, CloudRain, Award, TrendingUp, 
  CheckCircle2, XCircle, ExternalLink, Loader2, BarChart2, 
  Zap, Info, ChevronRight, RefreshCw, Printer, X
} from 'lucide-react';
import { 
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid 
} from 'recharts';

// --- Utilidad para llamadas a la API de Gemini con Exponential Backoff ---
async function fetchGeminiWithBackoff(url, payload, maxRetries = 3) {
  let delay = 1000;
  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        if (response.status === 429 || response.status >= 500) {
          throw new Error(`HTTP ${response.status}`);
        }
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error?.message || `Error HTTP ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      if (i === maxRetries - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
}

// --- Componente para barra de progreso / probabilidad ---
const ProbabilityBar = ({ label, value, colorClass = "bg-emerald-500", subtext }) => (
  <div className="mb-3">
    <div className="flex justify-between items-center mb-1">
      <span className="text-sm font-medium text-slate-200">{label}</span>
      <span className="text-sm font-bold text-white">{value}%</span>
    </div>
    <div className="w-full bg-slate-700/60 rounded-full h-2.5 overflow-hidden">
      <div 
        className={`h-2.5 rounded-full transition-all duration-1000 ease-out ${colorClass}`} 
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
    {subtext && <p className="text-xs text-slate-400 mt-1">{subtext}</p>}
  </div>
);

// --- Componente de Gráfica de Racha por Jugador (5, 10 o 20 partidos) ---
const PlayerTrendChart = ({ historial, isGK }) => {
  const [windowSize, setWindowSize] = useState(5);

  if (!historial || historial.length === 0) return null;

  const slicedData = historial.slice(-windowSize).map((item, idx) => ({
    name: item.rival ? `${item.rival}` : `P-${historial.slice(-windowSize).length - idx}`,
    ...item
  }));

  return (
    <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800 mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> Progreso y Racha
        </span>
        <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
          {[5, 10, 20].map(n => (
            <button
              key={n}
              type="button"
              onClick={() => setWindowSize(n)}
              className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-colors ${
                windowSize === n
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {n}P
            </button>
          ))}
        </div>
      </div>

      <div className="h-36 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={slicedData} margin={{ top: 5, right: 8, left: -24, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 9 }} interval="preserveStartEnd" />
            <YAxis tick={{ fill: '#94a3b8', fontSize: 9 }} allowDecimals={false} />
            <Tooltip
              contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px', fontSize: '11px' }}
              labelStyle={{ color: '#e2e8f0', fontWeight: 'bold' }}
            />
            {isGK ? (
              <Line type="monotone" dataKey="atajadas" name="Atajadas" stroke="#38bdf8" strokeWidth={2} dot={{ r: 2.5 }} />
            ) : (
              <>
                <Line type="monotone" dataKey="remates" name="Remates" stroke="#10b981" strokeWidth={2} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="alArco" name="Al Arco" stroke="#14b8a6" strokeWidth={2} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="faltas" name="Faltas" stroke="#f59e0b" strokeWidth={1.5} dot={{ r: 2 }} strokeDasharray="4 2" />
              </>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 mt-2 text-[10px] text-slate-400">
        {isGK ? (
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400" /> Atajadas</span>
        ) : (
          <>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Remates</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-teal-500" /> Al Arco</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Faltas</span>
          </>
        )}
      </div>
    </div>
  );
};

export default function App() {
  const [matchQuery, setMatchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [error, setError] = useState(null);
  const [analysisData, setAnalysisData] = useState(null);
  const [sources, setSources] = useState([]);
  const [activeTab, setActiveTab] = useState('general'); // general | jugadores | mercados
  const [playerSearchQuery, setPlayerSearchQuery] = useState('');
  const [searchingPlayer, setSearchingPlayer] = useState(false);
  const [playerSearchError, setPlayerSearchError] = useState(null);
  const [customMarketQuery, setCustomMarketQuery] = useState('');
  const [searchingMarket, setSearchingMarket] = useState(false);
  const [customMarketResults, setCustomMarketResults] = useState([]);
  const [customMarketError, setCustomMarketError] = useState(null);
  const [dismissedCards, setDismissedCards] = useState({});

  const dismissCard = (key) => {
    setDismissedCards(prev => ({ ...prev, [key]: true }));
  };

  // Función para exportar el informe completo a PDF usando una vista de impresión limpia
  const handleExportPDF = () => {
    if (!analysisData) return;
    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) return;

    const { partido, torneo, fechaEstadio, contexto, equipos, mercadosPrincipales, resultadosExactos, ambosAnotan, atajadasPorArquero, analisisJugadores } = analysisData;

    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <title>Informe_${partido.replace(/\s+/g, '_')}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #1e293b; margin: 24px; line-height: 1.4; }
          h1 { color: #0f172a; margin-bottom: 4px; font-size: 22px; }
          h2 { color: #047857; border-bottom: 2px solid #10b981; padding-bottom: 4px; margin-top: 22px; font-size: 16px; }
          .subtitle { color: #64748b; font-size: 12px; margin-bottom: 16px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
          .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; page-break-inside: avoid; }
          .badge { display: inline-block; background: #d1fae5; color: #065f46; font-weight: bold; padding: 2px 8px; border-radius: 12px; font-size: 11px; }
          .label { font-size: 11px; color: #475569; font-weight: bold; text-transform: uppercase; }
          .value { font-size: 14px; font-weight: bold; color: #0f172a; margin: 4px 0; }
          .desc { font-size: 11px; color: #334155; margin-top: 4px; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }
          th { background: #e2e8f0; color: #0f172a; }
          .notes-box { border: 1px dashed #64748b; padding: 12px; min-height: 80px; margin-top: 10px; border-radius: 8px; background: #ffffff; }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="no-print" style="margin-bottom: 16px; text-align: right;">
          <button onclick="window.print()" style="padding: 8px 16px; background: #10b981; color: white; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">Imprimir / Guardar como PDF</button>
        </div>
        <h1>${partido}</h1>
        <div class="subtitle">${torneo} • ${fechaEstadio} • Generado el ${new Date().toLocaleDateString('es-AR')}</div>

        <h2>1. Contexto, Equipos y Condiciones</h2>
        <div class="grid">
          <div class="card">
            <div class="label">Local: ${equipos.local.nombre}</div>
            <div class="desc"><strong>Formación:</strong> ${equipos.local.formacion}</div>
            <div class="desc"><strong>Racha:</strong> ${equipos.local.racha}</div>
            <div class="desc"><strong>Bajas:</strong> ${equipos.local.bajas}</div>
          </div>
          <div class="card">
            <div class="label">Visitante: ${equipos.visitante.nombre}</div>
            <div class="desc"><strong>Formación:</strong> ${equipos.visitante.formacion}</div>
            <div class="desc"><strong>Racha:</strong> ${equipos.visitante.racha}</div>
            <div class="desc"><strong>Bajas:</strong> ${equipos.visitante.bajas}</div>
          </div>
        </div>
        <div class="card">
          <div class="desc"><strong>Importancia:</strong> ${contexto.importancia}</div>
          <div class="desc"><strong>Resumen:</strong> ${contexto.resumen}</div>
          <div class="desc"><strong>Árbitro:</strong> ${contexto.arbitroNombre} — ${contexto.arbitroPerfil}</div>
          <div class="desc"><strong>Cancha y Clima:</strong> ${contexto.estadoCanchaClima}</div>
        </div>

        <h2>2. Mercados Principales y Ambos Anotan</h2>
        <table>
          <thead>
            <tr>
              <th>Mercado</th>
              <th>Proyección</th>
              <th>Probabilidad</th>
              <th>Explicación</th>
            </tr>
          </thead>
          <tbody>
            ${mercadosPrincipales.map(m => `
              <tr>
                <td><strong>${m.categoria}</strong></td>
                <td>${m.prediccion}</td>
                <td><span class="badge">${m.probabilidad}%</span></td>
                <td>${m.explicacion}</td>
              </tr>
            `).join('')}
            <tr>
              <td><strong>Ambos Anotan (BTTS)</strong></td>
              <td>${ambosAnotan.decision}</td>
              <td><span class="badge">Sí: ${ambosAnotan.probabilidadSi}% / No: ${ambosAnotan.probabilidadNo}%</span></td>
              <td>${ambosAnotan.explicacion}</td>
            </tr>
          </tbody>
        </table>

        <h2>3. Atajadas por Arquero y Resultados Exactos</h2>
        <div class="grid">
          ${(atajadasPorArquero || []).map(gk => `
            <div class="card">
              <div class="label">${gk.equipo} • Arquero</div>
              <div class="value">${gk.arquero}: ${gk.proyeccionAtajadas}</div>
              <div><span class="badge">${gk.probabilidadMasAlta}% Prob. Máx.</span></div>
              <div class="desc">${gk.explicacion}</div>
            </div>
          `).join('')}
        </div>
        <div class="grid">
          ${resultadosExactos.map(r => `
            <div class="card">
              <div class="value">Marcador ${r.marcador} <span class="badge">${r.probabilidad}%</span></div>
              <div class="desc">${r.explicacion}</div>
            </div>
          `).join('')}
        </div>

        <h2>4. Algoritmo por Jugador</h2>
        <table>
          <thead>
            <tr>
              <th>Jugador / Equipo</th>
              <th>Algoritmo</th>
              <th>Métricas Específicas (con Probabilidad)</th>
              <th>Análisis</th>
            </tr>
          </thead>
          <tbody>
            ${analisisJugadores.map(j => {
              const isGK = j.esArquero || j.posicion?.toLowerCase().includes('arquero') || j.posicion?.toLowerCase().includes('portero');
              const metrics = isGK
                ? `<strong>Atajadas:</strong> ${j.atajadasPosibles} (${j.probabilidadAtajadas ?? j.probabilidadDestacar}%)`
                : `<strong>Remates / Arco:</strong> ${j.rematesProyectados} / ${j.rematesAlArco} (${j.probabilidadRemates ?? j.probabilidadDestacar}%)<br/><strong>Faltas (H/R):</strong> ${j.faltasHechasRecibidas} (${j.probabilidadFaltas ?? j.probabilidadDestacar}%)`;
              return `
                <tr>
                  <td><strong>${j.nombre}</strong><br/><span style="font-size:11px;color:#64748b">${j.equipo} • ${j.posicion}</span></td>
                  <td><span class="badge">${j.indiceAlgoritmo}/100</span><br/><span style="font-size:10px">Gral: ${j.probabilidadDestacar}%</span></td>
                  <td>${metrics}<br/><span style="font-size:11px;color:#047857">Racha: ${j.rachaRivalSimilar}</span></td>
                  <td>${j.explicacion}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <h2>5. Notas Post-Partido (Comparación con lo real)</h2>
        <div class="notes-box">
          <span style="font-size:11px;color:#94a3b8;">Espacio para anotar resultado real, aciertos, desvíos y ajustes al algoritmo...</span>
        </div>

        <script>
          window.onload = function() {
            setTimeout(() => window.print(), 300);
          };
        </script>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  };

  const quickMatches = [
    "River Plate vs Boca Juniors",
    "Real Madrid vs Barcelona",
    "Manchester City vs Arsenal",
    "Argentina vs Brasil"
  ];

  const handleAnalyze = async (e, customQuery = null) => {
    if (e) e.preventDefault();
    const query = (customQuery || matchQuery).trim();
    if (!query) return;
    if (customQuery) setMatchQuery(customQuery);

    setLoading(true);
    setError(null);
    setAnalysisData(null);
    setSources([]);
    setActiveTab('general');
    setDismissedCards({});
    setCustomMarketResults([]);

    const apiKey = ""; // Canvas provee la clave automáticamente en tiempo de ejecución
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

    try {
      // PASO 1: Recopilación en tiempo real con Google Search Grounding
      setLoadingStep('Buscando formaciones, árbitro, clima, rachas y contexto en la web...');
      
      const searchSystemPrompt = `Eres un analista estadístico profesional de fútbol y scout de datos.
      Debes buscar información REAL y ACTUALIZADA en la web sobre el partido indicado por el usuario.
      Recopila con rigor:
      1. Fecha, torneo, estadio y contexto/importancia del partido para ambos equipos.
      2. VALIDACIÓN DE ALINEACIONES Y DATOS VIGENTES: Confirma que los nombres (arqueros, jugadores de campo y árbitro) correspondan al plantel activo, titularidades probables y bajas/lesionados reales de la fecha actual. Descarta cualquier dato histórico desactualizado.
      3. PROMEDIOS REALES DE TEMPORADA (LOCAL/VISITANTE): Busca obligatoriamente el promedio real por partido de cada equipo en la temporada vigente de: remates totales, remates al arco, córners, faltas cometidas/recibidas y tarjetas amarillas.
      4. Árbitro designado y su perfil (solo como modificador leve, no como factor único).
      5. Estado de la cancha y pronóstico del clima (si aplica).
      6. Partidos PASADOS de ambos equipos donde se hayan enfrentado contra rivales de SIMILAR RENDIMIENTO Y FORMACIÓN táctica (no te bases únicamente en cuotas de apuestas).
      7. DIVERSIFICACIÓN DE JUGADORES: Incluye no solo a los delanteros principales, sino también a jugadores de segunda línea (interiores, extremos opuestos o mediocampistas ofensivos con llegada o remate de media distancia) y ambos arqueros, con sus tendencias en los últimos 5, 10 y 20 partidos.
      Responde con un informe detallado en texto claro.`;

      const searchPayload = {
        contents: [{ parts: [{ text: `Recopila toda la información previa y estadísticas clave para el partido: ${query}` }] }],
        tools: [{ google_search: {} }],
        systemInstruction: { parts: [{ text: searchSystemPrompt }] }
      };

      const searchResult = await fetchGeminiWithBackoff(apiUrl, searchPayload);
      const searchCandidate = searchResult.candidates?.[0];
      const rawReport = searchCandidate?.content?.parts?.[0]?.text;

      if (!rawReport) {
        throw new Error("No se pudo recopilar información del partido desde la web.");
      }

      // Extraer fuentes de grounding
      let extractedSources = [];
      const groundingMetadata = searchCandidate.groundingMetadata;
      if (groundingMetadata?.groundingAttributions) {
        extractedSources = groundingMetadata.groundingAttributions
          .map(attr => ({
            uri: attr.web?.uri,
            title: attr.web?.title
          }))
          .filter(s => s.uri && s.title);
      }
      setSources(extractedSources);

      // PASO 2: Procesamiento algorítmico y generación de JSON estructurado con probabilidades
      setLoadingStep('Calculando algoritmos de rendimiento, probabilidades y métricas por jugador...');

      const structSystemPrompt = `Eres un motor de modelado estadístico de fútbol (estilo xG, Poisson y análisis táctico).
      A partir del siguiente informe recopilado de la web, genera un análisis estructurado y realista en formato JSON exacto.
      REGLAS OBLIGATORIAS DE CALIBRACIÓN:
      1. ANCLAJE A PROMEDIOS REALES: No infieras líneas altas de remates, córners o faltas solo por la formación (ej. 4-3-3), importancia o clima. Pondera primero el promedio real por partido de cada equipo en la temporada vigente (local/visitante). Si la suma de los promedios reales es inferior a la línea estándar, ajusta la proyección a la baja.
      2. COHERENCIA MATEMÁTICA ENTRE MERCADOS:
         - Si proyectas Ambos Anotan (BTTS): SÍ con más del 50%, la mayoría de los resultados exactos más probables deben reflejar goles de ambos equipos (evita listar 1-0 y 0-1 como opciones dominantes si proyectas partido abierto).
         - Si proyectas un volumen alto de remates totales y al arco (ej. +23 remates / +7 al arco), las atajadas proyectadas de los arqueros y la expectativa de goles deben ser proporcionales a esos números.
      3. AJUSTE DEL PESO DEL ÁRBITRO Y TARJETAS AMARILLAS: No uses el promedio histórico del árbitro como factor único para proyectar líneas altas de faltas o tarjetas. Pondera primero el promedio real de faltas cometidas/recibidas y de tarjetas amarillas por equipo en la temporada vigente (local/visitante) y el nivel de fricción del cruce; el perfil del colegiado actúa solo como un modificador leve (al alza o a la baja). Asegúrate de que la línea de tarjetas amarillas sea 100% proporcional a la línea de faltas proyectada (evita proyectar +6 tarjetas con pocas faltas o viceversa).
      4. DIVERSIFICACIÓN POR JUGADOR: No concentres las métricas individuales solo en el delantero centro y el extremo principal. Incluye obligatoriamente jugadores de segunda línea (interiores, extremos opuestos o mediocampistas ofensivos) con llegada al área o remate de media distancia.
      5. VALIDACIÓN DE ALINEACIONES VIGENTES: Confirma que todos los nombres (arqueros, jugadores de campo y árbitro) correspondan al plantel activo, titularidades probables y bajas reales de la fecha actual.
      6. ENFOQUE EN REMATES TOTALES: Frente a defensas en bloque bajo o partidos cerrados, prioriza las proyecciones de remates totales (absorben bloqueados/desviados) por encima de remates al arco.
      7. CONSISTENCIA INTERNA ENTRE SECCIONES: Verifica que el texto de Contexto, los Mercados Principales, los Resultados Exactos y el Algoritmo por Jugador cuenten la misma historia táctica. Evita contradicciones entre el volumen de remates/atajadas esperado para un equipo y el diagnóstico individual de su arquero o delanteros.
      8. DETERMINISMO Y PRECISIÓN: Mantén coherencia numérica estricta para que toda consulta posterior sobre este mismo partido o jugador se ancle a esta base estadística.
      - NO bases el análisis únicamente en cuotas de apuestas.
      - Todos los porcentajes (probabilidad) deben ser números enteros entre 0 y 100.
      - Cada predicción debe tener una explicación técnica concisa basada en el informe.
      - Selecciona y ordena en analisisJugadores SIEMPRE a los jugadores con MAYOR probabilidad e índice de algoritmo primero (al menos 5-6 jugadores: ambos arqueros, referentes ofensivos y segunda línea).
      - Separa estrictamente las atajadas totales por arquero (local y visitante) con su probabilidad más alta posible.
      - En analisisJugadores indica correctamente si esArquero (true/false), asigna probabilidades independientes a remates, faltas y atajadas, y genera un arreglo "historialPartidos" con 20 registros cronológicos (del más antiguo al más reciente).`;

      const structSchema = {
        type: "OBJECT",
        properties: {
          partido: { type: "STRING" },
          torneo: { type: "STRING" },
          fechaEstadio: { type: "STRING" },
          contexto: {
            type: "OBJECT",
            properties: {
              importancia: { type: "STRING" },
              resumen: { type: "STRING" },
              estadoCanchaClima: { type: "STRING" },
              arbitroNombre: { type: "STRING" },
              arbitroPerfil: { type: "STRING" }
            },
            required: ["importancia", "resumen", "estadoCanchaClima", "arbitroNombre", "arbitroPerfil"]
          },
          equipos: {
            type: "OBJECT",
            properties: {
              local: {
                type: "OBJECT",
                properties: {
                  nombre: { type: "STRING" },
                  formacion: { type: "STRING" },
                  racha: { type: "STRING" },
                  bajas: { type: "STRING" }
                },
                required: ["nombre", "formacion", "racha", "bajas"]
              },
              visitante: {
                type: "OBJECT",
                properties: {
                  nombre: { type: "STRING" },
                  formacion: { type: "STRING" },
                  racha: { type: "STRING" },
                  bajas: { type: "STRING" }
                },
                required: ["nombre", "formacion", "racha", "bajas"]
              }
            },
            required: ["local", "visitante"]
          },
          mercadosPrincipales: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                categoria: { type: "STRING" },
                prediccion: { type: "STRING" },
                probabilidad: { type: "INTEGER" },
                localTotal: { type: "STRING" },
                visitanteTotal: { type: "STRING" },
                primerTiempo: { type: "STRING" },
                segundoTiempo: { type: "STRING" },
                explicacion: { type: "STRING" }
              },
              required: ["categoria", "prediccion", "probabilidad", "localTotal", "visitanteTotal", "primerTiempo", "segundoTiempo", "explicacion"]
            }
          },
          tendenciaGoles: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                linea: { type: "STRING" },
                tendencia: { type: "STRING" },
                probabilidad: { type: "INTEGER" },
                explicacion: { type: "STRING" }
              },
              required: ["linea", "tendencia", "probabilidad", "explicacion"]
            }
          },
          resultadosExactos: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                marcador: { type: "STRING" },
                probabilidad: { type: "INTEGER" },
                explicacion: { type: "STRING" }
              },
              required: ["marcador", "probabilidad", "explicacion"]
            }
          },
          ambosAnotan: {
            type: "OBJECT",
            properties: {
              decision: { type: "STRING" },
              probabilidadSi: { type: "INTEGER" },
              probabilidadNo: { type: "INTEGER" },
              explicacion: { type: "STRING" }
            },
            required: ["decision", "probabilidadSi", "probabilidadNo", "explicacion"]
          },
          atajadasPorArquero: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                arquero: { type: "STRING" },
                equipo: { type: "STRING" },
                proyeccionAtajadas: { type: "STRING" },
                probabilidadMasAlta: { type: "INTEGER" },
                explicacion: { type: "STRING" }
              },
              required: ["arquero", "equipo", "proyeccionAtajadas", "probabilidadMasAlta", "explicacion"]
            }
          },
          analisisJugadores: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                nombre: { type: "STRING" },
                equipo: { type: "STRING" },
                posicion: { type: "STRING" },
                esArquero: { type: "BOOLEAN" },
                indiceAlgoritmo: { type: "INTEGER" },
                rachaRivalSimilar: { type: "STRING" },
                rematesProyectados: { type: "STRING" },
                rematesAlArco: { type: "STRING" },
                probabilidadRemates: { type: "INTEGER" },
                faltasHechasRecibidas: { type: "STRING" },
                probabilidadFaltas: { type: "INTEGER" },
                atajadasPosibles: { type: "STRING" },
                probabilidadAtajadas: { type: "INTEGER" },
                probabilidadDestacar: { type: "INTEGER" },
                explicacion: { type: "STRING" },
                historialPartidos: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      rival: { type: "STRING" },
                      remates: { type: "INTEGER" },
                      alArco: { type: "INTEGER" },
                      faltas: { type: "INTEGER" },
                      atajadas: { type: "INTEGER" }
                    },
                    required: ["rival", "remates", "alArco", "faltas", "atajadas"]
                  }
                }
              },
              required: [
                "nombre", "equipo", "posicion", "esArquero", "indiceAlgoritmo",
                "rachaRivalSimilar", "rematesProyectados", "rematesAlArco", "probabilidadRemates",
                "faltasHechasRecibidas", "probabilidadFaltas", "atajadasPosibles", "probabilidadAtajadas",
                "probabilidadDestacar", "explicacion", "historialPartidos"
              ]
            }
          }
        },
        required: [
          "partido", "torneo", "fechaEstadio", "contexto",
          "equipos", "mercadosPrincipales", "tendenciaGoles", "resultadosExactos",
          "ambosAnotan", "atajadasPorArquero", "analisisJugadores"
        ]
      };

      const structPayload = {
        contents: [{
          parts: [{
            text: `Informe recopilado del partido "${query}":\n\n${rawReport}\n\nGenera el JSON completo con:
            - En mercadosPrincipales incluye exactamente proyecciones para: "Remates Totales", "Remates al Arco", "Tarjetas Amarillas", "Córners Totales", "Faltas Totales". Para cada uno detalla OBLIGATORIAMENTE localTotal, visitanteTotal, primerTiempo y segundoTiempo (ej: "1°T: 4-5 | 2°T: 5-6" o el valor estimado separado).
            - En tendenciaGoles incluye 3 líneas clave ("Más/Menos 1.5 Goles", "Más/Menos 2.5 Goles", "Más/Menos 3.5 Goles") indicando en tendencia si va a "MÁS" o "MENOS", su probabilidad y explicación.
            - En atajadasPorArquero incluye exactamente 2 elementos: el arquero titular probable del equipo local y el del visitante, cada uno con su proyección de atajadas y su probabilidad más alta.
            - En resultadosExactos incluye los 3 marcadores exactos más probables.
            - En analisisJugadores incluye 4 a 6 jugadores clave (delanteros, mediocampistas y ambos arqueros), ordenados de mayor a menor según su probabilidad/algoritmo, con "historialPartidos" de 20 partidos (del más antiguo al más reciente) para graficar su progreso en 5, 10 y 20 partidos.`
          }]
        }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: structSchema
        },
        systemInstruction: { parts: [{ text: structSystemPrompt }] }
      };

      const structResult = await fetchGeminiWithBackoff(apiUrl, structPayload);
      const jsonText = structResult.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!jsonText) {
        throw new Error("No se pudo estructurar el análisis estadístico.");
      }

      const parsed = JSON.parse(jsonText);
      if (Array.isArray(parsed.analisisJugadores)) {
        parsed.analisisJugadores.sort(
          (a, b) => (b.indiceAlgoritmo - a.indiceAlgoritmo) || (b.probabilidadDestacar - a.probabilidadDestacar)
        );
      }
      setAnalysisData(parsed);

    } catch (err) {
      console.error("Error en análisis:", err);
      setError(err.message || "Ocurrió un error al recopilar o analizar los datos del partido.");
    } finally {
      setLoading(false);
      setLoadingStep('');
    }
  };

  // Buscador de jugador específico en tiempo real
  const handleSearchSpecificPlayer = async (e) => {
    e.preventDefault();
    const pName = playerSearchQuery.trim();
    if (!pName || !analysisData) return;

    // Verificar si el jugador ya fue analizado para mantener consistencia estricta
    const normalizedSearch = pName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const existingPlayer = analysisData.analisisJugadores.find(j => {
      const normName = j.nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return normName === normalizedSearch || normName.includes(normalizedSearch) || normalizedSearch.includes(normName);
    });
    if (existingPlayer) {
      setPlayerSearchError(`"${existingPlayer.nombre}" ya está analizado en este partido. Se mantienen sus métricas originales para garantizar consistencia.`);
      setPlayerSearchQuery('');
      return;
    }

    setSearchingPlayer(true);
    setPlayerSearchError(null);

    const apiKey = "";
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

    try {
      const searchPayload = {
        contents: [{
          parts: [{
            text: `Busca estadísticas recientes de ${pName} para el partido ${analysisData.partido} (${analysisData.torneo}): posición exacta, si es arquero o jugador de campo, racha contra rivales similares, remates, remates al arco, faltas hechas/recibidas o atajadas.`
          }]
        }],
        tools: [{ google_search: {} }]
      };

      const searchResult = await fetchGeminiWithBackoff(apiUrl, searchPayload);
      const rawPlayerReport = searchResult.candidates?.[0]?.content?.parts?.[0]?.text || "";

      const playerSchema = {
        type: "OBJECT",
        properties: {
          nombre: { type: "STRING" },
          equipo: { type: "STRING" },
          posicion: { type: "STRING" },
          esArquero: { type: "BOOLEAN" },
          indiceAlgoritmo: { type: "INTEGER" },
          rachaRivalSimilar: { type: "STRING" },
          rematesProyectados: { type: "STRING" },
          rematesAlArco: { type: "STRING" },
          probabilidadRemates: { type: "INTEGER" },
          faltasHechasRecibidas: { type: "STRING" },
          probabilidadFaltas: { type: "INTEGER" },
          atajadasPosibles: { type: "STRING" },
          probabilidadAtajadas: { type: "INTEGER" },
          probabilidadDestacar: { type: "INTEGER" },
          explicacion: { type: "STRING" },
          historialPartidos: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                rival: { type: "STRING" },
                remates: { type: "INTEGER" },
                alArco: { type: "INTEGER" },
                faltas: { type: "INTEGER" },
                atajadas: { type: "INTEGER" }
              },
              required: ["rival", "remates", "alArco", "faltas", "atajadas"]
            }
          }
        },
        required: [
          "nombre", "equipo", "posicion", "esArquero", "indiceAlgoritmo",
          "rachaRivalSimilar", "rematesProyectados", "rematesAlArco", "probabilidadRemates",
          "faltasHechasRecibidas", "probabilidadFaltas", "atajadasPosibles", "probabilidadAtajadas",
          "probabilidadDestacar", "explicacion", "historialPartidos"
        ]
      };

      const structPayload = {
        contents: [{
          parts: [{
            text: `Con este reporte del jugador "${pName}" para el partido "${analysisData.partido}":\n\n${rawPlayerReport}\n\nCONTEXTO BASE DEL PARTIDO YA CALCULADO (NO contradecir estos números):\n- Mercados Principales: ${JSON.stringify(analysisData.mercadosPrincipales.map(m => ({ cat: m.categoria, pred: m.prediccion, prob: m.probabilidad, local: m.localTotal, visit: m.visitanteTotal })))}\n- Ambos Anotan: ${analysisData.ambosAnotan.decision} (Sí: ${analysisData.ambosAnotan.probabilidadSi}% / No: ${analysisData.ambosAnotan.probabilidadNo}%)\n- Atajadas por Arquero: ${JSON.stringify(analysisData.atajadasPorArquero)}\n\nGenera el objeto JSON con su análisis algorítmico (basado en promedios reales de temporada y rendimiento contra rivales de similar formación, NO solo en cuotas). Valida que pertenezca al plantel activo. Prioriza proyecciones de remates totales sobre remates al arco si enfrenta bloque bajo o partido cerrado. Si es arquero marca esArquero: true. Incluye "historialPartidos" con 20 partidos (del más antiguo al más reciente).`
          }]
        }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: playerSchema,
          temperature: 0.1
        }
      };

      const structResult = await fetchGeminiWithBackoff(apiUrl, structPayload);
      const jsonText = structResult.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!jsonText) throw new Error("No se pudo calcular el algoritmo para este jugador.");

      const newPlayer = JSON.parse(jsonText);
      setAnalysisData(prev => ({
        ...prev,
        analisisJugadores: [newPlayer, ...prev.analisisJugadores].sort(
          (a, b) => (b.indiceAlgoritmo - a.indiceAlgoritmo) || (b.probabilidadDestacar - a.probabilidadDestacar)
        )
      }));
      setPlayerSearchQuery('');
    } catch (err) {
      setPlayerSearchError(err.message || "Error al buscar el jugador.");
    } finally {
      setSearchingPlayer(false);
    }
  };

  // Buscador de consultas puntuales en Mercados y Resultados
  const handleCustomMarketSearch = async (e) => {
    e.preventDefault();
    const q = customMarketQuery.trim();
    if (!q || !analysisData) return;

    // Verificar si ya se realizó esta misma consulta para garantizar consistencia total
    const normalizedQ = q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[¿?¡!.,]/g, "").trim();
    const existingResult = customMarketResults.find(r => {
      const normR = r.pregunta.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[¿?¡!.,]/g, "").trim();
      return normR === normalizedQ;
    });
    if (existingResult) {
      setCustomMarketError(`Esta consulta ya fue respondida más abajo con ${existingResult.probabilidad}% de probabilidad. Se mantiene el resultado para evitar contradicciones.`);
      setCustomMarketQuery('');
      return;
    }

    setSearchingMarket(true);
    setCustomMarketError(null);

    const apiKey = "";
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

    try {
      const schema = {
        type: "OBJECT",
        properties: {
          pregunta: { type: "STRING" },
          prediccion: { type: "STRING" },
          probabilidad: { type: "INTEGER" },
          explicacion: { type: "STRING" }
        },
        required: ["pregunta", "prediccion", "probabilidad", "explicacion"]
      };

      const payload = {
        contents: [{
          parts: [{
            text: `Partido: ${analysisData.partido} (${analysisData.torneo}).
            CONTEXTO BASE DEL PARTIDO YA CALCULADO (DEBES RESPETAR ESTOS NÚMEROS Y PROBABILIDADES SIN CONTRADECIRLOS):
            - Ambos Anotan (BTTS): ${analysisData.ambosAnotan.decision} (Sí: ${analysisData.ambosAnotan.probabilidadSi}% / No: ${analysisData.ambosAnotan.probabilidadNo}%)
            - Mercados Principales: ${JSON.stringify(analysisData.mercadosPrincipales.map(m => ({ categoria: m.categoria, prediccion: m.prediccion, probabilidad: m.probabilidad, local: m.localTotal, visitante: m.visitanteTotal })))}
            - Tendencia de Goles: ${JSON.stringify(analysisData.tendenciaGoles)}
            - Resultados Exactos: ${JSON.stringify(analysisData.resultadosExactos.map(r => ({ marcador: r.marcador, prob: r.probabilidad })))}
            - Árbitro: ${analysisData.contexto.arbitroNombre} (${analysisData.contexto.arbitroPerfil})

            Consulta puntual del usuario: "${q}".
            REGLA ESTRICTA: Si la pregunta se refiere a un mercado ya calculado (como ambos marcan, córners, tarjetas, faltas, remates o goles), utiliza EXACTAMENTE la misma predicción y probabilidad del contexto base. Solo ajusta si existe una novedad verificada de último momento (y explícala claramente).`
          }]
        }],
        tools: [{ google_search: {} }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: schema,
          temperature: 0.1
        }
      };

      const res = await fetchGeminiWithBackoff(apiUrl, payload);
      const jsonText = res.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!jsonText) throw new Error("No se pudo obtener respuesta para esta consulta.");

      const parsed = JSON.parse(jsonText);
      setCustomMarketResults(prev => [parsed, ...prev]);
      setCustomMarketQuery('');
    } catch (err) {
      setCustomMarketError(err.message || "Error al procesar la consulta.");
    } finally {
      setSearchingMarket(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500/30">
      {/* Header / Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <BarChart2 className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                FutData <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">AI LIVE</span>
              </h1>
              <p className="text-xs text-slate-400">Análisis Estadístico en Tiempo Real y Algoritmos de Rendimiento</p>
            </div>
          </div>
          
          {analysisData && (
            <div className="flex items-center gap-2">
              <button
                onClick={handleExportPDF}
                className="inline-flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Exportar PDF
              </button>
              <button
                onClick={() => handleAnalyze(null, matchQuery)}
                disabled={loading}
                className="inline-flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Actualizar datos en vivo
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Buscador Principal */}
        <section className="max-w-3xl mx-auto mb-10">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-2xl shadow-black/40">
            <h2 className="text-lg font-semibold text-white mb-1">Buscar y Analizar Partido</h2>
            <p className="text-sm text-slate-400 mb-4">
              Ingresa el cruce (ej: "River Plate vs Boca Juniors" o "Real Madrid vs Manchester City"). El sistema buscará datos en la web en tiempo real y ejecutará el modelo estadístico.
            </p>
            <form onSubmit={handleAnalyze} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={matchQuery}
                  onChange={(e) => setMatchQuery(e.target.value)}
                  placeholder="Ej: Racing vs Independiente, Argentina vs Brasil..."
                  className="w-full pl-11 pr-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                  disabled={loading}
                />
              </div>
              <button
                type="submit"
                disabled={loading || !matchQuery.trim()}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 disabled:opacity-50 disabled:cursor-not-allowed font-semibold text-white shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Analizando...
                  </>
                ) : (
                  <>
                    <Zap className="w-5 h-5" />
                    Ejecutar Análisis
                  </>
                )}
              </button>
            </form>

            {/* Sugerencias rápidas */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">Partidos sugeridos:</span>
              {quickMatches.map((m, i) => (
                <button
                  key={i}
                  onClick={() => handleAnalyze(null, m)}
                  disabled={loading}
                  className="text-xs px-3 py-1.5 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/80 transition-colors"
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Estado de Carga */}
        {loading && (
          <div className="max-w-2xl mx-auto my-12 bg-slate-900/60 border border-emerald-500/30 rounded-2xl p-8 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-emerald-500/10 flex items-center justify-center border border-emerald-500/30">
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            </div>
            <h3 className="text-lg font-semibold text-white mb-2">Recopilando e Integrando Datos en Tiempo Real</h3>
            <p className="text-sm text-emerald-400 font-medium animate-pulse">{loadingStep}</p>
            <div className="mt-6 grid grid-cols-3 gap-3 text-xs text-slate-400">
              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">🌐 Web Grounding</div>
              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">📊 Algoritmo de Rachas</div>
              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">🎯 Probabilidades xG</div>
            </div>
          </div>
        )}

        {/* Error */}
        {error && !loading && (
          <div className="max-w-2xl mx-auto my-8 bg-rose-950/40 border border-rose-500/40 rounded-2xl p-5 flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-semibold text-rose-300">Error al procesar el análisis</h4>
              <p className="text-xs text-rose-200/80 mt-1">{error}</p>
            </div>
          </div>
        )}

        {/* Resultados del Análisis */}
        {analysisData && !loading && (
          <div className="space-y-6 animate-fadeIn">
            {/* Cabecera del Partido */}
            <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/30 border border-slate-800 rounded-2xl p-6 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <span className="text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  {analysisData.torneo}
                </span>
                <span className="text-xs text-slate-400 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" /> {analysisData.fechaEstadio}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 items-center gap-6 py-2">
                {/* Local */}
                <div className="text-center md:text-left">
                  <div className="flex items-center justify-center md:justify-start gap-2 mb-1">
                    <Shield className="w-6 h-6 text-emerald-400" />
                    <h2 className="text-2xl font-bold text-white">{analysisData.equipos.local.nombre}</h2>
                  </div>
                  <p className="text-xs text-emerald-400 font-medium">Formación: {analysisData.equipos.local.formacion}</p>
                  <p className="text-xs text-slate-400 mt-1">Racha: {analysisData.equipos.local.racha}</p>
                </div>

                {/* VS */}
                <div className="flex flex-col items-center justify-center">
                  <div className="text-sm font-black tracking-widest text-slate-500 bg-slate-950/80 px-4 py-1.5 rounded-full border border-slate-800">
                    VS
                  </div>
                  <span className="text-xs text-amber-400 font-medium mt-2">
                    Importancia: {analysisData.contexto.importancia}
                  </span>
                </div>

                {/* Visitante */}
                <div className="text-center md:text-right">
                  <div className="flex items-center justify-center md:justify-end gap-2 mb-1">
                    <h2 className="text-2xl font-bold text-white">{analysisData.equipos.visitante.nombre}</h2>
                    <Shield className="w-6 h-6 text-teal-400" />
                  </div>
                  <p className="text-xs text-teal-400 font-medium">Formación: {analysisData.equipos.visitante.formacion}</p>
                  <p className="text-xs text-slate-400 mt-1">Racha: {analysisData.equipos.visitante.racha}</p>
                </div>
              </div>
            </div>

            {/* Navegación por Pestañas */}
            <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
              {[
                { id: 'general', label: 'Resumen y Contexto', icon: Info },
                { id: 'mercados', label: 'Mercados y Resultados', icon: Target },
                { id: 'jugadores', label: 'Algoritmo por Jugador', icon: Users }
              ].map(tab => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      active
                        ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20'
                        : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: Resumen y Contexto */}
            {activeTab === 'general' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-6">
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                    <h3 className="text-base font-semibold text-white mb-3 flex items-center gap-2">
                      <Activity className="w-5 h-5 text-emerald-400" /> Contexto General e Importancia
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{analysisData.contexto.resumen}</p>
                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800/80">
                        <h4 className="text-xs font-semibold text-emerald-400 uppercase mb-1">Bajas {analysisData.equipos.local.nombre}</h4>
                        <p className="text-xs text-slate-300">{analysisData.equipos.local.bajas}</p>
                      </div>
                      <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800/80">
                        <h4 className="text-xs font-semibold text-teal-400 uppercase mb-1">Bajas {analysisData.equipos.visitante.nombre}</h4>
                        <p className="text-xs text-slate-300">{analysisData.equipos.visitante.bajas}</p>
                      </div>
                    </div>
                  </div>

                  {/* Ambos Anotan */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base font-semibold text-white flex items-center gap-2">
                        <TrendingUp className="w-5 h-5 text-emerald-400" /> Pronóstico: Ambos Anotan (BTTS)
                      </h3>
                      <span className={`inline-flex items-center gap-1.5 text-sm font-bold px-3 py-1 rounded-full ${
                        analysisData.ambosAnotan.decision.toUpperCase().includes('S')
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                      }`}>
                        {analysisData.ambosAnotan.decision.toUpperCase().includes('S') ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                        {analysisData.ambosAnotan.decision}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-3">
                      <ProbabilityBar label="SÍ anotan ambos" value={analysisData.ambosAnotan.probabilidadSi} colorClass="bg-emerald-500" />
                      <ProbabilityBar label="NO anotan ambos" value={analysisData.ambosAnotan.probabilidadNo} colorClass="bg-rose-500" />
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">{analysisData.ambosAnotan.explicacion}</p>
                  </div>
                </div>

                {/* Sidebar: Árbitro y Cancha */}
                <div className="space-y-6">
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                    <h3 className="text-base font-semibold text-white mb-3 flex items-center gap-2">
                      <Award className="w-5 h-5 text-amber-400" /> Reputación del Árbitro
                    </h3>
                    <p className="text-sm font-bold text-amber-300 mb-1">{analysisData.contexto.arbitroNombre}</p>
                    <p className="text-xs text-slate-300 leading-relaxed">{analysisData.contexto.arbitroPerfil}</p>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                    <h3 className="text-base font-semibold text-white mb-3 flex items-center gap-2">
                      <CloudRain className="w-5 h-5 text-sky-400" /> Estado de Cancha y Clima
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{analysisData.contexto.estadoCanchaClima}</p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Mercados y Resultados Exactos */}
            {activeTab === 'mercados' && (
              <div className="space-y-6">
                {/* Buscador de consultas puntuales */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                    <Search className="w-4 h-4 text-emerald-400" /> Consultar mercado o pregunta puntual
                  </h3>
                  <p className="text-xs text-slate-400 mb-3">
                    Preguntá cualquier dato específico sobre este partido (ej: "¿Habrá penal?", "¿Quién patea más córners en el 1T?", "¿Habrá tarjeta roja?").
                  </p>
                  <form onSubmit={handleCustomMarketSearch} className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={customMarketQuery}
                      onChange={(e) => setCustomMarketQuery(e.target.value)}
                      placeholder="Ej: ¿Habrá gol antes del minuto 30? ¿Más de 0.5 rojas?"
                      className="flex-1 px-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      disabled={searchingMarket}
                    />
                    <button
                      type="submit"
                      disabled={searchingMarket || !customMarketQuery.trim()}
                      className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      {searchingMarket ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                      {searchingMarket ? 'Consultando...' : 'Consultar'}
                    </button>
                  </form>
                  {customMarketError && (
                    <p className="text-xs text-rose-400 mt-2">{customMarketError}</p>
                  )}
                  {customMarketResults.length > 0 && (
                    <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                      {customMarketResults.map((item, idx) => (
                        !dismissedCards[`custom-${idx}`] && (
                        <div key={idx} className="relative bg-slate-950/70 border border-emerald-500/30 rounded-xl p-4 pr-9">
                          <button
                            onClick={() => dismissCard(`custom-${idx}`)}
                            title="Ocultar predicción"
                            className="absolute top-2.5 right-2.5 p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800/80 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <span className="text-xs text-slate-400 font-medium">{item.pregunta}</span>
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 shrink-0">
                              {item.probabilidad}%
                            </span>
                          </div>
                          <p className="text-sm font-bold text-white mb-2">{item.prediccion}</p>
                          <ProbabilityBar label="Probabilidad estimada" value={item.probabilidad} colorClass="bg-emerald-500" />
                          <p className="text-xs text-slate-400 mt-1">{item.explicacion}</p>
                        </div>
                        )
                      ))}
                    </div>
                  )}
                </div>

                {/* Mercados desglosados por Equipo y por Tiempos */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {analysisData.mercadosPrincipales.map((m, i) => (
                    !dismissedCards[`mercado-${i}`] && (
                    <div key={i} className="relative bg-slate-900 border border-slate-800 rounded-2xl p-5 pt-7 flex flex-col justify-between hover:border-emerald-500/40 transition-colors">
                      <button
                        onClick={() => dismissCard(`mercado-${i}`)}
                        title="Ocultar predicción"
                        className="absolute top-3 right-3 p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{m.categoria}</span>
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            {m.probabilidad}% Prob.
                          </span>
                        </div>
                        <p className="text-xl font-bold text-white mb-3">{m.prediccion}</p>
                        <ProbabilityBar 
                          label="Confianza del modelo" 
                          value={m.probabilidad} 
                          colorClass={m.probabilidad >= 70 ? "bg-emerald-500" : m.probabilidad >= 50 ? "bg-amber-500" : "bg-rose-500"} 
                        />
                        {(m.localTotal || m.visitanteTotal || m.primerTiempo || m.segundoTiempo) && (
                          <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                            <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800">
                              <span className="text-emerald-400 font-semibold block">Local</span>
                              <span className="text-slate-200">{m.localTotal || '-'}</span>
                            </div>
                            <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800">
                              <span className="text-teal-400 font-semibold block">Visitante</span>
                              <span className="text-slate-200">{m.visitanteTotal || '-'}</span>
                            </div>
                            <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800">
                              <span className="text-amber-400 font-semibold block">1° Tiempo</span>
                              <span className="text-slate-200">{m.primerTiempo || '-'}</span>
                            </div>
                            <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800">
                              <span className="text-sky-400 font-semibold block">2° Tiempo</span>
                              <span className="text-slate-200">{m.segundoTiempo || '-'}</span>
                            </div>
                          </div>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed mt-3 pt-3 border-t border-slate-800/80">
                        {m.explicacion}
                      </p>
                    </div>
                    )
                  ))}
                </div>

                {/* Tendencia de Goles (Más / Menos) */}
                {analysisData.tendenciaGoles && analysisData.tendenciaGoles.length > 0 && (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                    <h3 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-emerald-400" /> Tendencia de Goles (Más / Menos por Probabilidad)
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {analysisData.tendenciaGoles.map((tg, i) => {
                        if (dismissedCards[`goles-${i}`]) return null;
                        const isOver = tg.tendencia?.toUpperCase().includes('MÁS') || tg.tendencia?.toUpperCase().includes('MAS') || tg.tendencia?.toUpperCase().includes('OVER');
                        return (
                          <div key={i} className="relative bg-slate-950/70 border border-slate-800 rounded-xl p-4 pr-9">
                            <button
                              onClick={() => dismissCard(`goles-${i}`)}
                              title="Ocultar predicción"
                              className="absolute top-2.5 right-2.5 p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                            >
                              <X className="w-4 h-4" />
                            </button>
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-semibold text-slate-300">{tg.linea}</span>
                              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isOver ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                                {tg.tendencia}
                              </span>
                            </div>
                            <ProbabilityBar label="Probabilidad" value={tg.probabilidad} colorClass={isOver ? 'bg-emerald-500' : 'bg-rose-500'} />
                            <p className="text-xs text-slate-400 mt-1">{tg.explicacion}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Atajadas Totales por Arquero */}
                {analysisData.atajadasPorArquero && analysisData.atajadasPorArquero.length > 0 && (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                    <h3 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
                      <Shield className="w-5 h-5 text-sky-400" /> Atajadas Proyectadas por Arquero (Mayor Probabilidad)
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {analysisData.atajadasPorArquero.map((gk, i) => (
                        !dismissedCards[`gk-${i}`] && (
                        <div key={i} className="relative bg-slate-950/70 border border-slate-800 rounded-xl p-5 pr-10">
                          <button
                            onClick={() => dismissCard(`gk-${i}`)}
                            title="Ocultar predicción"
                            className="absolute top-3 right-3 p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                          <div className="flex items-start justify-between mb-3">
                            <div>
                              <span className="text-xs font-semibold text-sky-400 uppercase">{gk.equipo}</span>
                              <h4 className="text-lg font-bold text-white">{gk.arquero}</h4>
                            </div>
                            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/30">
                              {gk.probabilidadMasAlta}% Prob. Máx.
                            </span>
                          </div>
                          <p className="text-2xl font-black text-white mb-3">{gk.proyeccionAtajadas}</p>
                          <ProbabilityBar label="Probabilidad más alta" value={gk.probabilidadMasAlta} colorClass="bg-sky-500" />
                          <p className="text-xs text-slate-400 mt-2 leading-relaxed">{gk.explicacion}</p>
                        </div>
                        )
                      ))}
                    </div>
                  </div>
                )}

                {/* Resultados Exactos Posibles */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                  <h3 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
                    <Flag className="w-5 h-5 text-emerald-400" /> Resultados Exactos Más Probables
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {analysisData.resultadosExactos.map((res, i) => (
                      !dismissedCards[`res-${i}`] && (
                      <div key={i} className="relative bg-slate-950/70 border border-slate-800 rounded-xl p-4 pr-9">
                        <button
                          onClick={() => dismissCard(`res-${i}`)}
                          title="Ocultar predicción"
                          className="absolute top-2.5 right-2.5 p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-2xl font-black text-white tracking-wider">{res.marcador}</span>
                          <span className="text-sm font-bold text-emerald-400">{res.probabilidad}%</span>
                        </div>
                        <ProbabilityBar label="Probabilidad" value={res.probabilidad} colorClass="bg-teal-500" />
                        <p className="text-xs text-slate-400 mt-2">{res.explicacion}</p>
                      </div>
                      )
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Algoritmo por Jugador */}
            {activeTab === 'jugadores' && (
              <div className="space-y-6">
                {/* Buscador de jugador específico */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                    <Search className="w-4 h-4 text-emerald-400" /> Buscar probabilidad de un jugador específico
                  </h3>
                  <p className="text-xs text-slate-400 mb-3">
                    Ingresa el nombre de cualquier jugador de este partido para calcular su algoritmo y probabilidades individuales en tiempo real.
                  </p>
                  <form onSubmit={handleSearchSpecificPlayer} className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={playerSearchQuery}
                      onChange={(e) => setPlayerSearchQuery(e.target.value)}
                      placeholder="Ej: Julián Álvarez, Vinicius Jr, Emiliano Martínez..."
                      className="flex-1 px-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      disabled={searchingPlayer}
                    />
                    <button
                      type="submit"
                      disabled={searchingPlayer || !playerSearchQuery.trim()}
                      className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      {searchingPlayer ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                      {searchingPlayer ? 'Analizando...' : 'Agregar Jugador'}
                    </button>
                  </form>
                  {playerSearchError && (
                    <p className="text-xs text-rose-400 mt-2">{playerSearchError}</p>
                  )}
                </div>

                {/* Lista de jugadores con filtros según posición */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {analysisData.analisisJugadores.map((jug, i) => {
                    if (dismissedCards[`jug-${i}`]) return null;
                    const isGK = jug.esArquero || jug.posicion?.toLowerCase().includes('arquero') || jug.posicion?.toLowerCase().includes('portero');
                    return (
                      <div key={i} className="relative bg-slate-900 border border-slate-800 rounded-2xl p-6 pt-8 hover:border-teal-500/40 transition-colors">
                        <button
                          onClick={() => dismissCard(`jug-${i}`)}
                          title="Ocultar jugador"
                          className="absolute top-3 right-3 p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <div className="flex items-start justify-between gap-4 mb-4">
                          <div>
                            <span className="text-xs font-semibold text-teal-400 uppercase">{jug.equipo} • {jug.posicion}</span>
                            <h3 className="text-lg font-bold text-white">{jug.nombre}</h3>
                          </div>
                          <div className="text-center bg-slate-950 border border-emerald-500/30 rounded-xl px-3 py-1.5">
                            <span className="block text-[10px] uppercase text-slate-400 font-semibold">Algoritmo</span>
                            <span className="text-lg font-black text-emerald-400">{jug.indiceAlgoritmo}/100</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-xs">
                          {isGK ? (
                            <div className="bg-slate-950/70 p-3 rounded-xl border border-sky-500/30 sm:col-span-2">
                              <span className="text-sky-400 block mb-1 font-medium">Atajadas proyectadas</span>
                              <span className="text-white font-bold text-sm block mb-2">{jug.atajadasPosibles}</span>
                              <ProbabilityBar label="Probabilidad de atajadas" value={jug.probabilidadAtajadas ?? jug.probabilidadDestacar} colorClass="bg-sky-500" />
                            </div>
                          ) : (
                            <>
                              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                                <span className="text-slate-400 block mb-0.5">Remates / Al Arco</span>
                                <span className="text-white font-semibold block mb-2">{jug.rematesProyectados} / {jug.rematesAlArco}</span>
                                <ProbabilityBar label="Prob. Remates" value={jug.probabilidadRemates ?? jug.probabilidadDestacar} colorClass="bg-teal-500" />
                              </div>
                              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                                <span className="text-slate-400 block mb-0.5">Faltas (Hechas / Recib.)</span>
                                <span className="text-white font-semibold block mb-2">{jug.faltasHechasRecibidas}</span>
                                <ProbabilityBar label="Prob. Faltas" value={jug.probabilidadFaltas ?? jug.probabilidadDestacar} colorClass="bg-amber-500" />
                              </div>
                            </>
                          )}
                          <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800 sm:col-span-2">
                            <span className="text-slate-400 block mb-0.5">Racha vs. Formación Similar</span>
                            <span className="text-emerald-300 font-medium">{jug.rachaRivalSimilar}</span>
                          </div>
                        </div>

                        <PlayerTrendChart historial={jug.historialPartidos} isGK={isGK} />

                        <ProbabilityBar
                          label="Probabilidad general de destacar"
                          value={jug.probabilidadDestacar}
                          colorClass="bg-emerald-500"
                        />
                        <p className="text-xs text-slate-400 mt-2 leading-relaxed">{jug.explicacion}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}