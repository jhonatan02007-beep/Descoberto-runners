import React, { useState, useMemo } from 'react';
import {
  Activity,
  Users,
  Calendar,
  Calculator,
  Settings,
  Plus,
  Edit3,
  Trash2,
  CheckCircle2,
  Search,
  Download,
  RefreshCw,
  Flame,
  TrendingUp,
  Award,
  UserCheck,
  X,
  FileSpreadsheet,
  Timer
} from 'lucide-react';

// --- FUNÇÕES AUXILIARES DE CÁLCULO (TEMPO, PACE, VAN) ---

function parseTimeToSeconds(timeStr) {
  if (!timeStr) return 0;
  const parts = String(timeStr).trim().split(':').map(Number);
  if (parts.some(isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function formatSecondsToTime(totalSeconds) {
  const sec = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function kmhToPace(kmh) {
  if (!kmh || kmh <= 0) return '--:--';
  const secondsPerKm = 3600 / kmh;
  return formatSecondsToTime(secondsPerKm);
}

function getSuggestedVanFactor(distanceM, timeSec) {
  if (distanceM <= 3000) {
    if (timeSec <= 720) return 100; // <= 12 min
    if (timeSec <= 960) return 96;  // 12–16 min
    return 93;                      // > 16 min
  }
  if (distanceM <= 5000) return 94;
  if (distanceM <= 10000) return 89;
  if (distanceM <= 15000) return 85;
  return 81;
}

function renderSpeedPace(vanKmh, pctMin, pctMax) {
  const vMin = Number(((vanKmh * pctMin) / 100).toFixed(1));
  const vMax = Number(((vanKmh * pctMax) / 100).toFixed(1));
  return {
    vMin,
    vMax,
    paceSlow: kmhToPace(vMin),
    paceFast: kmhToPace(vMax)
  };
}

function calcSplitTime(distanceM, speedKmh) {
  if (!speedKmh || speedKmh <= 0) return '--:--';
  const speedMs = speedKmh / 3.6;
  const seconds = distanceM / speedMs;
  return formatSecondsToTime(seconds);
}

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

// --- CONSTANTES DE ZONAS E GRUPOS ---

const ZONES = [
  { id: 'Z1', name: 'Regenerativo', minPct: 60, maxPct: 69, color: 'bg-sky-500', softBg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200', desc: 'Soltura, aquecimento e recuperação ativa.' },
  { id: 'Z2', name: 'Aeróbio Base', minPct: 70, maxPct: 79, color: 'bg-emerald-500', softBg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', desc: 'Rodagens confortáveis e longões de resistência.' },
  { id: 'Z3', name: 'Tempo Run / Ritmo', minPct: 80, maxPct: 87, color: 'bg-amber-500', softBg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', desc: 'Ritmo sustentado moderado a firme.' },
  { id: 'Z4', name: 'Limiar Anaeróbio', minPct: 88, maxPct: 94, color: 'bg-orange-500', softBg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200', desc: 'Esforço forte controlado, melhora a tolerância ao lactato.' },
  { id: 'Z5', name: 'VO2max / Tiros', minPct: 95, maxPct: 105, color: 'bg-rose-500', softBg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200', desc: 'Intervalados curtos e médios em alta intensidade.' }
];

const GROUPS = ['Performance', 'Intermediário', 'Iniciante'];
const TARGET_GROUPS = ['Todos', 'Performance', 'Intermediário', 'Iniciante'];

const GROUP_STYLES = {
  Performance: {
    badge: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    solid: 'bg-indigo-600 text-white border-indigo-600',
    soft: 'bg-indigo-50 border-indigo-200 text-indigo-700',
    text: 'text-indigo-700',
    dot: 'bg-indigo-500'
  },
  Intermediário: {
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    solid: 'bg-emerald-600 text-white border-emerald-600',
    soft: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    text: 'text-emerald-700',
    dot: 'bg-emerald-500'
  },
  Iniciante: {
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    solid: 'bg-amber-500 text-white border-amber-500',
    soft: 'bg-amber-50 border-amber-200 text-amber-700',
    text: 'text-amber-700',
    dot: 'bg-amber-500'
  },
  Todos: {
    badge: 'bg-slate-200 text-slate-800 border-slate-300',
    solid: 'bg-slate-800 text-white border-slate-800',
    soft: 'bg-slate-100 border-slate-200 text-slate-700',
    text: 'text-slate-700',
    dot: 'bg-slate-500'
  }
};

// --- DADOS INICIAIS REALISTAS ---

const INITIAL_ATHLETES = [
  {
    id: 'a1',
    nome: 'Marcilene Toledo',
    grupo: 'Performance',
    objetivo: 'Pódio Geral / 10km Ranking G10',
    tempo3000m: '13:45',
    vanKmh: 13.64,
    metodoPredicao: 'Teste 3000m (96%)',
    dataAvaliacao: '2026-12-20',
    stravaConectado: true,
    historicoAvaliacoes: [
      { data: '2026-12-20', distanciaM: 3000, tempoStr: '13:45', paceMedio: '4:35', vanEstimadaKmh: 13.64, metodo: 'Teste 3000m (96%)' },
      { data: '2026-10-12', distanciaM: 5000, tempoStr: '24:10', paceMedio: '4:50', vanEstimadaKmh: 13.2, metodo: 'Prova 5km (94%)' }
    ]
  },
  {
    id: 'a2',
    nome: 'Leandro de Paula',
    grupo: 'Performance',
    objetivo: 'Sub 40min nos 10km G10',
    tempo3000m: '11:48',
    vanKmh: 15.25,
    metodoPredicao: 'Teste 3000m (100%)',
    dataAvaliacao: '2026-12-22',
    stravaConectado: true,
    historicoAvaliacoes: [
      { data: '2026-12-22', distanciaM: 3000, tempoStr: '11:48', paceMedio: '3:56', vanEstimadaKmh: 15.25, metodo: 'Teste 3000m (100%)' }
    ]
  },
  {
    id: 'a3',
    nome: 'Ana Paula Costa',
    grupo: 'Performance',
    objetivo: 'Meia Maratona / G10',
    tempo3000m: '15:10',
    vanKmh: 12.36,
    metodoPredicao: 'Teste 3000m (96%)',
    dataAvaliacao: '2026-12-18',
    stravaConectado: true,
    historicoAvaliacoes: [
      { data: '2026-12-18', distanciaM: 3000, tempoStr: '15:10', paceMedio: '5:03', vanEstimadaKmh: 12.36, metodo: 'Teste 3000m (96%)' }
    ]
  },
  {
    id: 'a4',
    nome: 'Alessandra Ravagnani',
    grupo: 'Performance',
    objetivo: 'Top 5 Faixa Etária G10',
    tempo3000m: '14:25',
    vanKmh: 13.0,
    metodoPredicao: 'Teste 3000m (96%)',
    dataAvaliacao: '2026-12-19',
    stravaConectado: false,
    historicoAvaliacoes: [
      { data: '2026-12-19', distanciaM: 3000, tempoStr: '14:25', paceMedio: '4:48', vanEstimadaKmh: 13.0, metodo: 'Teste 3000m (96%)' }
    ]
  },
  {
    id: 'a5',
    nome: 'Laisa Toledo',
    grupo: 'Intermediário',
    objetivo: 'Evolução 5km G10',
    tempo3000m: '16:40',
    vanKmh: 11.61,
    metodoPredicao: 'Teste 3000m (93%)',
    dataAvaliacao: '2026-12-15',
    stravaConectado: true,
    historicoAvaliacoes: [
      { data: '2026-12-15', distanciaM: 3000, tempoStr: '16:40', paceMedio: '5:33', vanEstimadaKmh: 11.61, metodo: 'Teste 3000m (93%)' }
    ]
  },
  {
    id: 'a6',
    nome: 'Natiara Araújo',
    grupo: 'Intermediário',
    objetivo: 'Completar 10km forte',
    tempo3000m: '16:15',
    vanKmh: 11.91,
    metodoPredicao: 'Teste 3000m (93%)',
    dataAvaliacao: '2026-12-14',
    stravaConectado: false,
    historicoAvaliacoes: [
      { data: '2026-12-14', distanciaM: 3000, tempoStr: '16:15', paceMedio: '5:25', vanEstimadaKmh: 11.91, metodo: 'Teste 3000m (93%)' }
    ]
  },
  {
    id: 'a7',
    nome: 'Phelipe',
    grupo: 'Performance',
    objetivo: 'Top 3 Geral Ranking G10',
    tempo3000m: '11:20',
    vanKmh: 15.88,
    metodoPredicao: 'Teste 3000m (100%)',
    dataAvaliacao: '2026-12-23',
    stravaConectado: true,
    historicoAvaliacoes: [
      { data: '2026-12-23', distanciaM: 3000, tempoStr: '11:20', paceMedio: '3:47', vanEstimadaKmh: 15.88, metodo: 'Teste 3000m (100%)' }
    ]
  },
  {
    id: 'a8',
    nome: 'Mayara',
    grupo: 'Iniciante',
    objetivo: 'Regularidade nos 5km',
    tempo3000m: '17:30',
    vanKmh: 11.06,
    metodoPredicao: 'Teste 3000m (93%)',
    dataAvaliacao: '2026-12-10',
    stravaConectado: false,
    historicoAvaliacoes: [
      { data: '2026-12-10', distanciaM: 3000, tempoStr: '17:30', paceMedio: '5:50', vanEstimadaKmh: 11.06, metodo: 'Teste 3000m (93%)' }
    ]
  },
  {
    id: 'a9',
    nome: 'Rafael Souza',
    grupo: 'Iniciante',
    objetivo: 'Completar primeiros 5km sem caminhar',
    tempo3000m: '18:50',
    vanKmh: 10.28,
    metodoPredicao: 'Teste 3000m (93%)',
    dataAvaliacao: '2026-12-12',
    stravaConectado: true,
    historicoAvaliacoes: [
      { data: '2026-12-12', distanciaM: 3000, tempoStr: '18:50', paceMedio: '6:17', vanEstimadaKmh: 10.28, metodo: 'Teste 3000m (93%)' }
    ]
  }
];

const INITIAL_WORKOUTS = [
  {
    id: 'w1',
    dia: 'Segunda-feira',
    grupoAlvo: 'Todos',
    titulo: 'Regenerativo & Soltura',
    categoria: 'Regenerativo',
    observacao: 'Mantenha a cadência leve e o foco na respiração nasal se possível.',
    aquecimento: { pctMin: 62, pctMax: 66, descricao: '5 min caminhada rápida + trote muito leve' },
    principal: { tipo: 'continuo', repeticoes: 1, distanciaM: 5000, duracaoMin: 30, pctMin: 65, pctMax: 72, recuperacao: '-' },
    desaquecimento: { pctMin: 60, pctMax: 65, descricao: '5 min alongamento dinâmico e mobilidade de tornozelo' }
  },
  {
    id: 'w2_perf',
    dia: 'Terça-feira',
    grupoAlvo: 'Performance',
    titulo: 'Intervalado VO2max (6x 1000m)',
    categoria: 'VO2max / Tiros',
    observacao: 'Busque consistência em todos os 6 tiros. Foco no ritmo forte de competição.',
    aquecimento: { pctMin: 68, pctMax: 74, descricao: '12 min trote progressivo + 4 educativos + 3 acelerações' },
    principal: { tipo: 'tiro', repeticoes: 6, distanciaM: 1000, duracaoMin: 0, pctMin: 96, pctMax: 101, recuperacao: '2 min trote leve' },
    desaquecimento: { pctMin: 64, pctMax: 68, descricao: '8 min trote solto para baixar a frequência cardíaca' }
  },
  {
    id: 'w2_inter',
    dia: 'Terça-feira',
    grupoAlvo: 'Intermediário',
    titulo: 'Intervalado Ritmo (5x 800m)',
    categoria: 'VO2max / Tiros',
    observacao: 'Mantenha postura alta e braços relaxados. Não queime a largada no primeiro tiro.',
    aquecimento: { pctMin: 65, pctMax: 70, descricao: '10 min trote leve + educativos básicos' },
    principal: { tipo: 'tiro', repeticoes: 5, distanciaM: 800, duracaoMin: 0, pctMin: 92, pctMax: 98, recuperacao: '2 min trote / caminhada' },
    desaquecimento: { pctMin: 62, pctMax: 66, descricao: '6 min trote regenerativo' }
  },
  {
    id: 'w2_inic',
    dia: 'Terça-feira',
    grupoAlvo: 'Iniciante',
    titulo: 'Tiros Curtos & Adaptação (6x 400m)',
    categoria: 'Adaptação / Velocidade',
    observacao: 'Excelente treino para ganhar confiança no ritmo mais vivo com segurança.',
    aquecimento: { pctMin: 60, pctMax: 66, descricao: '8 min caminhada acelerada + trote leve' },
    principal: { tipo: 'tiro', repeticoes: 6, distanciaM: 400, duracaoMin: 0, pctMin: 86, pctMax: 93, recuperacao: '2 min caminhada ativa' },
    desaquecimento: { pctMin: 60, pctMax: 64, descricao: '5 min caminhada leve + alongamento' }
  },
  {
    id: 'w3',
    dia: 'Quinta-feira',
    grupoAlvo: 'Todos',
    titulo: 'Tempo Run / Limiar',
    categoria: 'Limiar',
    observacao: 'Treino contínuo em ritmo firme e controlado (sensação de esforço 7-8/10).',
    aquecimento: { pctMin: 68, pctMax: 73, descricao: '10 min de rodagem leve + 3 acelerações de 80m' },
    principal: { tipo: 'continuo', repeticoes: 1, distanciaM: 6000, duracaoMin: 25, pctMin: 84, pctMax: 90, recuperacao: '-' },
    desaquecimento: { pctMin: 64, pctMax: 68, descricao: '6 min trote regenerativo' }
  },
  {
    id: 'w4',
    dia: 'Sábado',
    grupoAlvo: 'Todos',
    titulo: 'Longão da Equipe - Descoberto',
    categoria: 'Aeróbio Base',
    observacao: 'Treino coletivo saindo da Praça da Matriz às 06:00h. Hidratação a cada 4km.',
    aquecimento: { pctMin: 65, pctMax: 70, descricao: 'Primeiros 2km controlando bem o ritmo' },
    principal: { tipo: 'continuo', repeticoes: 1, distanciaM: 12000, duracaoMin: 65, pctMin: 72, pctMax: 80, recuperacao: '-' },
    desaquecimento: { pctMin: 62, pctMax: 66, descricao: '5 min caminhada + alongamento em grupo' }
  }
];

export default function App() {
  const [role, setRole] = useState('professor'); // 'professor' | 'aluno'
  const [coachTab, setCoachTab] = useState('van'); // 'van' | 'prescricao' | 'alunos' | 'sheets'
  const [studentTab, setStudentTab] = useState('treinos'); // 'treinos' | 'zonas' | 'calculadora'

  const [athletes, setAthletes] = useState(INITIAL_ATHLETES);
  const [workouts, setWorkouts] = useState(INITIAL_WORKOUTS);
  const [completedWorkouts, setCompletedWorkouts] = useState({});
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  // --- ESTADO DO ALUNO ---
  const [activeStudentId, setActiveStudentId] = useState(INITIAL_ATHLETES[0].id);
  const activeStudent = useMemo(
    () => athletes.find((a) => a.id === activeStudentId) || athletes[0],
    [athletes, activeStudentId]
  );

  // --- ESTADO DA ABA AVALIAÇÃO & VAN (PROFESSOR) ---
  const [vanAthleteId, setVanAthleteId] = useState(INITIAL_ATHLETES[0].id);
  const [evalDistanceM, setEvalDistanceM] = useState(3000);
  const [evalTimeStr, setEvalTimeStr] = useState('13:45');
  const [evalFactorMode, setEvalFactorMode] = useState('auto'); // 'auto' | 'direto' | 'manual'
  const [evalManualFactor, setEvalManualFactor] = useState(96);

  const vanAthlete = useMemo(
    () => athletes.find((a) => a.id === vanAthleteId) || athletes[0],
    [athletes, vanAthleteId]
  );

  const handleSelectVanAthlete = (id) => {
    setVanAthleteId(id);
    const found = athletes.find((a) => a.id === id);
    if (found) {
      setEvalDistanceM(3000);
      setEvalTimeStr(found.tempo3000m || '15:00');
    }
  };

  const vanCalc = useMemo(() => {
    const sec = parseTimeToSeconds(evalTimeStr);
    if (!sec || !evalDistanceM || evalDistanceM <= 0) return null;
    const speedKmh = (evalDistanceM / sec) * 3.6;
    const suggested = getSuggestedVanFactor(evalDistanceM, sec);
    const factor = evalFactorMode === 'direto' ? 100 : evalFactorMode === 'manual' ? Number(evalManualFactor) || 100 : suggested;
    const estimatedVan = Number((speedKmh / (factor / 100)).toFixed(2));
    return {
      sec,
      speedKmh: Number(speedKmh.toFixed(2)),
      paceMedio: kmhToPace(speedKmh),
      factor,
      estimatedVan
    };
  }, [evalDistanceM, evalTimeStr, evalFactorMode, evalManualFactor]);

  const handleApplyVan = () => {
    if (!vanCalc || !vanAthlete) return;
    const metodoLabel = evalDistanceM === 3000 ? `Teste 3000m (${vanCalc.factor}%)` : `Prova ${(evalDistanceM / 1000).toFixed(1)}km (${vanCalc.factor}%)`;
    const today = new Date().toISOString().split('T')[0];
    setAthletes((prev) =>
      prev.map((a) => {
        if (a.id !== vanAthlete.id) return a;
        return {
          ...a,
          tempo3000m: evalDistanceM === 3000 ? evalTimeStr : a.tempo3000m,
          vanKmh: vanCalc.estimatedVan,
          metodoPredicao: metodoLabel,
          dataAvaliacao: today,
          historicoAvaliacoes: [
            {
              data: today,
              distanciaM: evalDistanceM,
              tempoStr: evalTimeStr,
              paceMedio: vanCalc.paceMedio,
              vanEstimadaKmh: vanCalc.estimatedVan,
              metodo: metodoLabel
            },
            ...(a.historicoAvaliacoes || [])
          ]
        };
      })
    );
    showToast(`VAN de ${vanAthlete.nome} atualizada para ${vanCalc.estimatedVan} km/h!`);
  };

  // --- ESTADO DA ABA PRESCRIÇÃO (PROFESSOR) ---
  const [previewAthleteId, setPreviewAthleteId] = useState(INITIAL_ATHLETES[0].id);
  const [workoutGroupFilter, setWorkoutGroupFilter] = useState('Todos');
  const previewAthlete = useMemo(
    () => athletes.find((a) => a.id === previewAthleteId) || athletes[0],
    [athletes, previewAthleteId]
  );
  const [editingWorkout, setEditingWorkout] = useState(null);

  const handleOpenNewWorkout = () => {
    setEditingWorkout({
      id: `w_${Date.now()}`,
      dia: 'Quarta-feira',
      grupoAlvo: 'Todos',
      titulo: 'Novo Treino Intervalado',
      categoria: 'VO2max / Tiros',
      observacao: 'Respeitar os intervalos de recuperação.',
      aquecimento: { pctMin: 65, pctMax: 70, descricao: '10 min trote leve' },
      principal: { tipo: 'tiro', repeticoes: 6, distanciaM: 400, duracaoMin: 0, pctMin: 95, pctMax: 100, recuperacao: '1m30s trote' },
      desaquecimento: { pctMin: 62, pctMax: 66, descricao: '5 min soltura' }
    });
  };

  const handleSaveWorkout = (e) => {
    e.preventDefault();
    if (!editingWorkout) return;
    setWorkouts((prev) => {
      const exists = prev.some((w) => w.id === editingWorkout.id);
      if (exists) return prev.map((w) => (w.id === editingWorkout.id ? editingWorkout : w));
      return [...prev, editingWorkout];
    });
    showToast(`Treino "${editingWorkout.titulo}" salvo!`);
    setEditingWorkout(null);
  };

  const handleDeleteWorkout = (id) => {
    setWorkouts((prev) => prev.filter((w) => w.id !== id));
    showToast('Treino removido.');
  };

  // --- ESTADO DA ABA ALUNOS (PROFESSOR) ---
  const [searchAluno, setSearchAluno] = useState('');
  const [alunoGroupFilter, setAlunoGroupFilter] = useState('Todos');
  const [showNewAlunoModal, setShowNewAlunoModal] = useState(false);
  const [newAlunoForm, setNewAlunoForm] = useState({
    nome: '',
    grupo: 'Intermediário',
    objetivo: 'Evolução Ranking G10',
    tempo3000m: '15:00'
  });

  const groupCounts = useMemo(() => {
    return athletes.reduce(
      (acc, a) => {
        const g = a.grupo || 'Intermediário';
        acc[g] = (acc[g] || 0) + 1;
        return acc;
      },
      { Performance: 0, Intermediário: 0, Iniciante: 0 }
    );
  }, [athletes]);

  const handleChangeAthleteGroup = (athleteId, newGroup) => {
    setAthletes((prev) =>
      prev.map((a) => (a.id === athleteId ? { ...a, grupo: newGroup } : a))
    );
    const target = athletes.find((a) => a.id === athleteId);
    showToast(`${target?.nome || 'Atleta'} movido para o grupo ${newGroup}!`);
  };

  const handleAddAluno = (e) => {
    e.preventDefault();
    if (!newAlunoForm.nome.trim()) return;
    const sec = parseTimeToSeconds(newAlunoForm.tempo3000m) || 900;
    const speed = (3000 / sec) * 3.6;
    const factor = getSuggestedVanFactor(3000, sec);
    const van = Number((speed / (factor / 100)).toFixed(2));
    const novo = {
      id: `a_${Date.now()}`,
      nome: newAlunoForm.nome.trim(),
      grupo: newAlunoForm.grupo || 'Intermediário',
      objetivo: newAlunoForm.objetivo.trim() || 'Saúde e Performance',
      tempo3000m: newAlunoForm.tempo3000m || '15:00',
      vanKmh: van,
      metodoPredicao: `Teste 3000m (${factor}%)`,
      dataAvaliacao: new Date().toISOString().split('T')[0],
      stravaConectado: false,
      historicoAvaliacoes: [
        {
          data: new Date().toISOString().split('T')[0],
          distanciaM: 3000,
          tempoStr: newAlunoForm.tempo3000m || '15:00',
          paceMedio: kmhToPace(speed),
          vanEstimadaKmh: van,
          metodo: `Teste 3000m (${factor}%)`
        }
      ]
    };
    setAthletes((prev) => [novo, ...prev]);
    setShowNewAlunoModal(false);
    setNewAlunoForm({ nome: '', grupo: 'Intermediário', objetivo: 'Evolução Ranking G10', tempo3000m: '15:00' });
    showToast(`${novo.nome} cadastrado no grupo ${novo.grupo} com VAN de ${van} km/h!`);
  };

  // --- ESTADO DA ABA GOOGLE SHEETS ---
  const [sheetsAthletesUrl, setSheetsAthletesUrl] = useState('');
  const [sheetsWorkoutsUrl, setSheetsWorkoutsUrl] = useState('');
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);

  const handleSyncSheets = async () => {
    if (!sheetsAthletesUrl.trim() && !sheetsWorkoutsUrl.trim()) {
      showToast('Cole pelo menos uma URL CSV publicada do Google Sheets.');
      return;
    }
    setIsSyncingSheets(true);
    const updatedMsg = [];
    try {
      if (sheetsAthletesUrl.trim()) {
        const res = await fetch(sheetsAthletesUrl.trim());
        if (!res.ok) throw new Error('Falha ao baixar CSV de Alunos.');
        const text = await res.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length >= 2) {
          const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
          const parsedAthletes = lines.slice(1).map((line, idx) => {
            const cols = parseCsvLine(line);
            const row = {};
            headers.forEach((h, i) => { row[h] = cols[i] || ''; });
            const tempo = row.tempo_3000m || row.tempo3000m || '15:00';
            const sec = parseTimeToSeconds(tempo) || 900;
            const speed = (3000 / sec) * 3.6;
            const vanVal = Number(row.van_kmh || row.vankmh) || Number((speed / (getSuggestedVanFactor(3000, sec) / 100)).toFixed(2));
            const rawGroup = (row.grupo || 'Intermediário').trim();
            const normalizedGroup = GROUPS.find((g) => g.toLowerCase() === rawGroup.toLowerCase()) || 'Intermediário';
            return {
              id: `sheet_a_${idx}`,
              nome: row.nome || `Atleta ${idx + 1}`,
              grupo: normalizedGroup,
              objetivo: row.objetivo || 'Ranking G10',
              tempo3000m: tempo,
              vanKmh: vanVal,
              stravaConectado: ['true', 'sim', '1', 'yes'].includes((row.strava_conectado || '').toLowerCase()),
              metodoPredicao: 'Importado Google Sheets',
              dataAvaliacao: new Date().toISOString().split('T')[0],
              historicoAvaliacoes: []
            };
          });
          if (parsedAthletes.length > 0) {
            setAthletes(parsedAthletes);
            updatedMsg.push(`${parsedAthletes.length} alunos`);
          }
        }
      }

      if (sheetsWorkoutsUrl.trim()) {
        const res = await fetch(sheetsWorkoutsUrl.trim());
        if (!res.ok) throw new Error('Falha ao baixar CSV de Treinos.');
        const text = await res.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length >= 2) {
          const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
          const parsedWorkouts = lines.slice(1).map((line, idx) => {
            const cols = parseCsvLine(line);
            const row = {};
            headers.forEach((h, i) => { row[h] = cols[i] || ''; });
            const rawTarget = (row.grupo_alvo || 'Todos').trim();
            const normalizedTarget = TARGET_GROUPS.find((g) => g.toLowerCase() === rawTarget.toLowerCase()) || 'Todos';
            const pctSingle = Number(row.pct_van) || 0;
            return {
              id: `sheet_w_${idx}`,
              dia: row.dia || 'Treino',
              grupoAlvo: normalizedTarget,
              titulo: row.titulo || `Treino ${idx + 1}`,
              categoria: row.tipo || 'Aeróbio Base',
              observacao: row.descricao || row.detalhes || '',
              aquecimento: { pctMin: 65, pctMax: 70, descricao: '10 min leve' },
              principal: {
                tipo: (row.tipo || '').toLowerCase().includes('tiro') ? 'tiro' : 'continuo',
                repeticoes: Number(row.repeticoes) || 1,
                distanciaM: Number(row.distancia_m || row.distanciam) || 5000,
                duracaoMin: Number(row.duracaomin) || 30,
                pctMin: pctSingle ? Math.max(55, pctSingle - 3) : (Number(row.pctmin) || 75),
                pctMax: pctSingle ? Math.min(110, pctSingle + 2) : (Number(row.pctmax) || 85),
                recuperacao: row.recuperacao || '-'
              },
              desaquecimento: { pctMin: 62, pctMax: 66, descricao: '5 min trote solto' }
            };
          });
          if (parsedWorkouts.length > 0) {
            setWorkouts(parsedWorkouts);
            updatedMsg.push(`${parsedWorkouts.length} treinos`);
          }
        }
      }

      if (updatedMsg.length > 0) {
        showToast(`Sincronizado: ${updatedMsg.join(' e ')}!`);
      } else {
        showToast('Nenhum dado válido encontrado nas planilhas.');
      }
    } catch (err) {
      showToast(err.message || 'Erro ao sincronizar Google Sheets.');
    } finally {
      setIsSyncingSheets(false);
    }
  };

  const downloadSampleCsv = (type) => {
    const content = type === 'alunos'
      ? 'nome,grupo,tempo_3000m,van_kmh,strava_conectado\nMarcilene Toledo,Performance,13:45,13.64,sim\nLeandro de Paula,Performance,11:48,15.25,sim\nLaisa Toledo,Intermediário,16:40,11.61,sim\nMayara,Iniciante,17:30,11.06,nao'
      : 'dia,titulo,grupo_alvo,tipo,pct_van,repeticoes,distancia_m,recuperacao,descricao\nSegunda-feira,Regenerativo,Todos,continuo,68,1,5000,-,5km leve soltando a musculatura\nTerça-feira,Tiros 1000m,Performance,tiro,98,6,1000,2 min trote,Consistência em todos os 6 tiros\nTerça-feira,Tiros 800m,Intermediário,tiro,95,5,800,2 min trote,Postura alta e braços relaxados\nTerça-feira,Tiros 400m,Iniciante,tiro,90,6,400,2 min caminhada,Ganhar confiança no ritmo';
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `modelo_${type}_descoberto_runners.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- CALCULADORA RÁPIDA (ALUNO) ---
  const [calcDistKm, setCalcDistKm] = useState(5);
  const [calcTimeStr, setCalcTimeStr] = useState('25:00');
  const calcResult = useMemo(() => {
    const sec = parseTimeToSeconds(calcTimeStr);
    if (!sec || !calcDistKm || calcDistKm <= 0) return null;
    const speedKmh = (calcDistKm * 1000 / sec) * 3.6;
    return {
      speedKmh: speedKmh.toFixed(2),
      pace: kmhToPace(speedKmh)
    };
  }, [calcDistKm, calcTimeStr]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 font-sans pb-16">
      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-5 py-3 rounded-2xl shadow-xl text-sm font-bold flex items-center gap-2 border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* HEADER */}
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center shadow-lg">
              <Flame className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-black tracking-tight leading-none">Descoberto Runners</h1>
              <p className="text-xs text-slate-400 font-medium mt-0.5">Prescrição por Grupos & VAN • Prof. Jhonatan</p>
            </div>
          </div>

          <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700 self-start sm:self-auto">
            <button
              onClick={() => setRole('professor')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                role === 'professor' ? 'bg-orange-500 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5" /> Professor
            </button>
            <button
              onClick={() => setRole('aluno')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                role === 'aluno' ? 'bg-orange-500 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" /> Aluno
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* ==================== VISÃO DO PROFESSOR ==================== */}
        {role === 'professor' && (
          <div className="space-y-6">
            {/* Abas do Professor */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'van', label: 'Avaliação & VAN', icon: TrendingUp },
                { id: 'prescricao', label: 'Prescrição (% VAN)', icon: Calendar },
                { id: 'alunos', label: `Alunos & Grupos (${athletes.length})`, icon: Users },
                { id: 'sheets', label: 'Google Sheets (CSV)', icon: FileSpreadsheet }
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setCoachTab(t.id)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all border ${
                      coachTab === t.id
                        ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* ABA 1: AVALIAÇÃO & PREDIÇÃO DA VAN */}
            {coachTab === 'van' && (
              <div className="grid lg:grid-cols-5 gap-6">
                <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
                  <div>
                    <h2 className="text-xl font-black text-slate-900">Motor de Predição da VAN</h2>
                    <p className="text-sm text-slate-500">Insira o resultado do teste de 3000m ou de uma prova recente para calcular e atualizar a VAN do atleta.</p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Selecionar Atleta</label>
                      <select
                        value={vanAthleteId}
                        onChange={(e) => handleSelectVanAthlete(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900"
                      >
                        {athletes.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nome} — Grupo {a.grupo || 'Intermediário'} (Atual: {a.vanKmh} km/h)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Distância do Teste / Prova</label>
                      <select
                        value={evalDistanceM}
                        onChange={(e) => setEvalDistanceM(Number(e.target.value))}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                      >
                        <option value={3000}>Teste de 3000m</option>
                        <option value={5000}>Prova 5km</option>
                        <option value={10000}>Prova 10km</option>
                        <option value={15000}>Prova 15km</option>
                        <option value={21100}>Meia Maratona (21.1km)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Tempo Realizado (MM:SS ou HH:MM:SS)</label>
                      <input
                        type="text"
                        value={evalTimeStr}
                        onChange={(e) => setEvalTimeStr(e.target.value)}
                        placeholder="Ex.: 13:45"
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Fator de Ajuste (% da VAN)</label>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { id: 'auto', label: 'Automático (por duração)' },
                          { id: 'direto', label: 'Direto (100%)' },
                          { id: 'manual', label: 'Manual' }
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setEvalFactorMode(m.id)}
                            className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                              evalFactorMode === m.id
                                ? 'bg-orange-500 text-white border-orange-500'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                        {evalFactorMode === 'manual' && (
                          <input
                            type="number"
                            min={70}
                            max={105}
                            value={evalManualFactor}
                            onChange={(e) => setEvalManualFactor(e.target.value)}
                            className="w-20 bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-sm font-bold"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  {vanCalc && (
                    <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <p className="text-xs uppercase font-bold text-orange-400">VAN Estimada ({vanCalc.factor}% da VAN)</p>
                        <div className="flex items-baseline gap-3 mt-1">
                          <span className="text-4xl font-black">{vanCalc.estimatedVan} <span className="text-lg font-bold text-slate-400">km/h</span></span>
                          <span className="text-lg font-mono font-bold text-emerald-400">{kmhToPace(vanCalc.estimatedVan)} /km</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          Velocidade média no teste: {vanCalc.speedKmh} km/h ({vanCalc.paceMedio}/km)
                        </p>
                      </div>
                      <button
                        onClick={handleApplyVan}
                        className="px-5 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-black shadow-lg"
                      >
                        Aplicar Nova VAN
                      </button>
                    </div>
                  )}
                </div>

                {/* Histórico do Atleta */}
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-black text-slate-900">Histórico de {vanAthlete.nome}</h3>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${GROUP_STYLES[vanAthlete.grupo || 'Intermediário'].badge}`}>
                      {vanAthlete.grupo || 'Intermediário'}
                    </span>
                  </div>
                  <div className="space-y-3">
                    {(vanAthlete.historicoAvaliacoes || []).length === 0 ? (
                      <p className="text-sm text-slate-400">Nenhuma avaliação registrada ainda.</p>
                    ) : (
                      vanAthlete.historicoAvaliacoes.map((h, idx) => (
                        <div key={idx} className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
                          <div className="flex items-center justify-between font-bold text-slate-800">
                            <span>{h.metodo}</span>
                            <span className="text-slate-400">{h.data}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">{(h.distanciaM / 1000).toFixed(1)}km em <strong className="font-mono">{h.tempoStr}</strong> ({h.paceMedio}/km)</span>
                            <span className="font-black text-orange-600">VAN: {h.vanEstimadaKmh} km/h</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ABA 2: PRESCRIÇÃO BASEADA EM % DA VAN */}
            {coachTab === 'prescricao' && (
              <div className="space-y-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-xl font-black text-slate-900">Prescrição por Grupo & % da VAN</h2>
                      <p className="text-sm text-slate-500">Crie treinos para <strong>Todos</strong> ou específicos para <strong>Performance</strong>, <strong>Intermediário</strong> ou <strong>Iniciante</strong>.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                        <span className="text-xs font-bold text-slate-500">Pré-visualizar:</span>
                        <select
                          value={previewAthleteId}
                          onChange={(e) => setPreviewAthleteId(e.target.value)}
                          className="bg-transparent text-sm font-bold text-slate-900 focus:outline-none"
                        >
                          {athletes.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.nome} • {a.grupo} ({a.vanKmh} km/h)
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        onClick={handleOpenNewWorkout}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold shadow-md shadow-orange-500/20"
                      >
                        <Plus className="w-4 h-4" /> Novo Treino
                      </button>
                    </div>
                  </div>

                  {/* Filtro de Treinos por Grupo-Alvo */}
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                    <span className="text-xs font-bold uppercase text-slate-400 mr-1">Filtrar Grupo-Alvo:</span>
                    {TARGET_GROUPS.map((g) => (
                      <button
                        key={g}
                        onClick={() => setWorkoutGroupFilter(g)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                          workoutGroupFilter === g
                            ? GROUP_STYLES[g].solid
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lista de Treinos com Pré-visualização */}
                <div className="grid md:grid-cols-2 gap-4">
                  {workouts
                    .filter((w) => workoutGroupFilter === 'Todos' || (w.grupoAlvo || 'Todos') === workoutGroupFilter)
                    .map((w) => {
                      const targetG = w.grupoAlvo || 'Todos';
                      const gStyle = GROUP_STYLES[targetG] || GROUP_STYLES.Todos;
                      const refAthlete =
                        targetG !== 'Todos' && previewAthlete.grupo !== targetG
                          ? athletes.find((a) => a.grupo === targetG) || previewAthlete
                          : previewAthlete;
                      const pSp = renderSpeedPace(refAthlete.vanKmh, w.principal.pctMin, w.principal.pctMax);
                      const splitFast = w.principal.tipo === 'tiro' ? calcSplitTime(w.principal.distanciaM, refAthlete.vanKmh * (w.principal.pctMax / 100)) : null;
                      const splitSlow = w.principal.tipo === 'tiro' ? calcSplitTime(w.principal.distanciaM, refAthlete.vanKmh * (w.principal.pctMin / 100)) : null;

                      return (
                        <div key={w.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between space-y-4">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2 mb-1">
                                  <span className="text-xs font-black uppercase text-orange-600">{w.dia}</span>
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${gStyle.badge}`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${gStyle.dot}`} />
                                    Grupo: {targetG}
                                  </span>
                                </div>
                                <h3 className="text-lg font-black text-slate-900">{w.titulo}</h3>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => setEditingWorkout(w)}
                                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                  title="Editar"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDeleteWorkout(w.id)}
                                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                  title="Excluir"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-3 space-y-2 text-xs">
                              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                                <p className="font-bold text-slate-700">Parte Principal ({w.principal.pctMin}%–{w.principal.pctMax}% VAN)</p>
                                <p className="text-slate-600 mt-0.5">
                                  {w.principal.tipo === 'tiro'
                                    ? `${w.principal.repeticoes}x ${w.principal.distanciaM}m (rec: ${w.principal.recuperacao})`
                                    : `Contínuo: ${(w.principal.distanciaM / 1000).toFixed(1)}km ou ${w.principal.duracaoMin}min`}
                                </p>
                                <div className="mt-2 pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2 font-bold text-slate-900">
                                  <span className="text-slate-500">Ex.: {refAthlete.nome} ({refAthlete.grupo}):</span>
                                  <span className="text-orange-600 font-mono">{pSp.paceSlow}–{pSp.paceFast}/km</span>
                                  <span className="text-slate-600">{pSp.vMin}–{pSp.vMax} km/h</span>
                                  {w.principal.tipo === 'tiro' && splitFast && (
                                    <span className="px-2 py-0.5 rounded bg-orange-100 text-orange-800 font-mono">
                                      Tiro: {splitFast}–{splitSlow}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* ABA 3: ALUNOS & GRUPOS */}
            {coachTab === 'alunos' && (
              <div className="space-y-5">
                {/* Resumo de Contagem por Grupo */}
                <div className="grid grid-cols-3 gap-3 sm:gap-4">
                  {GROUPS.map((g) => {
                    const st = GROUP_STYLES[g];
                    return (
                      <button
                        key={g}
                        onClick={() => setAlunoGroupFilter(alunoGroupFilter === g ? 'Todos' : g)}
                        className={`text-left rounded-2xl border p-4 transition-all shadow-sm ${
                          alunoGroupFilter === g ? `${st.soft} ring-2 ring-offset-1 ring-slate-300` : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${st.text || 'text-slate-700'}`}>
                            <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                            {g}
                          </span>
                          <Users className="w-4 h-4 text-slate-400 hidden sm:block" />
                        </div>
                        <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-2">{groupCounts[g] || 0}</p>
                        <p className="text-[11px] text-slate-500 font-medium">atletas no grupo</p>
                      </button>
                    );
                  })}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row gap-3 flex-1">
                      <div className="relative flex-1 max-w-md">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchAluno}
                          onChange={(e) => setSearchAluno(e.target.value)}
                          placeholder="Buscar aluno..."
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                        {TARGET_GROUPS.map((g) => (
                          <button
                            key={g}
                            onClick={() => setAlunoGroupFilter(g)}
                            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap border transition-all ${
                              alunoGroupFilter === g
                                ? GROUP_STYLES[g].solid
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      onClick={() => setShowNewAlunoModal(true)}
                      className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold"
                    >
                      <Plus className="w-4 h-4" /> Adicionar Aluno
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                          <th className="py-3 px-3">Atleta</th>
                          <th className="py-3 px-3">Grupo de Treino</th>
                          <th className="py-3 px-3">Tempo 3000m</th>
                          <th className="py-3 px-3">VAN Atual</th>
                          <th className="py-3 px-3">Pace na VAN</th>
                          <th className="py-3 px-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {athletes
                          .filter((a) => a.nome.toLowerCase().includes(searchAluno.toLowerCase()))
                          .filter((a) => alunoGroupFilter === 'Todos' || (a.grupo || 'Intermediário') === alunoGroupFilter)
                          .map((a) => {
                            const g = a.grupo || 'Intermediário';
                            const gStyle = GROUP_STYLES[g] || GROUP_STYLES.Intermediário;
                            return (
                              <tr key={a.id} className="hover:bg-slate-50">
                                <td className="py-3 px-3">
                                  <p className="font-bold text-slate-900">{a.nome}</p>
                                  <p className="text-xs text-slate-500">{a.objetivo}</p>
                                </td>
                                <td className="py-3 px-3">
                                  <select
                                    value={g}
                                    onChange={(e) => handleChangeAthleteGroup(a.id, e.target.value)}
                                    className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-400 ${gStyle.badge}`}
                                  >
                                    {GROUPS.map((opt) => (
                                      <option key={opt} value={opt} className="bg-white text-slate-900 font-semibold">
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-3 px-3 font-mono font-semibold text-slate-700">{a.tempo3000m || '--:--'}</td>
                                <td className="py-3 px-3 font-black text-orange-600">{a.vanKmh} km/h</td>
                                <td className="py-3 px-3 font-mono font-bold text-slate-800">{kmhToPace(a.vanKmh)} /km</td>
                                <td className="py-3 px-3 text-right">
                                  <button
                                    onClick={() => {
                                      handleSelectVanAthlete(a.id);
                                      setCoachTab('van');
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold border border-orange-200"
                                  >
                                    Avaliar VAN
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ABA 4: GOOGLE SHEETS CSV */}
            {coachTab === 'sheets' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
                <div>
                  <h2 className="text-xl font-black text-slate-900">Sincronizar com Google Sheets (CSV)</h2>
                  <p className="text-sm text-slate-500">Publique sua planilha na web como CSV (Arquivo → Compartilhar → Publicar na web) e cole os links abaixo.</p>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">URL CSV — Aba Alunos</label>
                    <input
                      type="url"
                      value={sheetsAthletesUrl}
                      onChange={(e) => setSheetsAthletesUrl(e.target.value)}
                      placeholder="https://docs.google.com/.../pub?output=csv"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">URL CSV — Aba Treinos</label>
                    <input
                      type="url"
                      value={sheetsWorkoutsUrl}
                      onChange={(e) => setSheetsWorkoutsUrl(e.target.value)}
                      placeholder="https://docs.google.com/.../pub?output=csv"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={handleSyncSheets}
                    disabled={isSyncingSheets}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncingSheets ? 'animate-spin' : ''}`} />
                    {isSyncingSheets ? 'Sincronizando...' : 'Sincronizar Agora'}
                  </button>
                  <button
                    onClick={() => downloadSampleCsv('alunos')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold"
                  >
                    <Download className="w-4 h-4" /> Modelo Alunos CSV
                  </button>
                  <button
                    onClick={() => downloadSampleCsv('treinos')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold"
                  >
                    <Download className="w-4 h-4" /> Modelo Treinos CSV
                  </button>
                </div>

                <div className="grid md:grid-cols-2 gap-4 pt-2">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <p className="text-xs font-bold uppercase text-slate-600 mb-1">Cabeçalhos esperados (Alunos)</p>
                    <code className="text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded block overflow-x-auto">
                      nome,grupo,tempo_3000m,van_kmh,strava_conectado
                    </code>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <p className="text-xs font-bold uppercase text-slate-600 mb-1">Cabeçalhos esperados (Treinos)</p>
                    <code className="text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded block overflow-x-auto">
                      dia,titulo,grupo_alvo,tipo,pct_van,repeticoes,distancia_m,recuperacao,descricao
                    </code>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== VISÃO DO ALUNO ==================== */}
        {role === 'aluno' && (
          <div className="space-y-6">
            {/* Barra de Seleção do Aluno + Card de VAN */}
            <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 text-white rounded-3xl p-6 shadow-xl">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-700/80">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-400">
                      <Flame className="w-3.5 h-3.5" /> Área do Atleta
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${GROUP_STYLES[activeStudent.grupo || 'Intermediário'].badge}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${GROUP_STYLES[activeStudent.grupo || 'Intermediário'].dot}`} />
                      Grupo {activeStudent.grupo || 'Intermediário'}
                    </span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-black mt-1.5">Olá, {activeStudent.nome}!</h2>
                  <p className="text-sm text-slate-400 mt-0.5">{activeStudent.objetivo}</p>
                </div>

                {/* Seletor Visualizar Como */}
                <div className="bg-slate-800/90 border border-slate-700 rounded-xl p-2.5 flex items-center gap-2 self-start md:self-auto">
                  <span className="text-xs text-slate-400 font-semibold pl-1">Visualizar como:</span>
                  <select
                    value={activeStudentId}
                    onChange={(e) => setActiveStudentId(e.target.value)}
                    className="bg-slate-900 text-white text-sm font-bold px-3 py-1.5 rounded-lg border border-slate-700 focus:outline-none focus:border-orange-500"
                  >
                    {athletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} ({a.grupo || 'Intermediário'} • {a.vanKmh} km/h)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-5">
                <div>
                  <p className="text-xs text-slate-400 uppercase font-bold">Sua VAN Atual</p>
                  <p className="text-2xl sm:text-3xl font-black text-orange-400 mt-0.5">{activeStudent.vanKmh} km/h</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase font-bold">Pace na VAN</p>
                  <p className="text-2xl sm:text-3xl font-black font-mono text-white mt-0.5">{kmhToPace(activeStudent.vanKmh)} /km</p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-xs text-slate-400 uppercase font-bold">Base de Cálculo</p>
                  <p className="text-sm font-bold text-emerald-400 mt-1.5">{activeStudent.metodoPredicao || 'Teste 3000m'}</p>
                </div>
              </div>
            </div>

            {/* Abas do Aluno */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'treinos', label: 'Meus Treinos', icon: Calendar },
                { id: 'zonas', label: 'Zonas (Z1–Z5)', icon: Activity },
                { id: 'calculadora', label: 'Calculadora de Pace', icon: Calculator }
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setStudentTab(t.id)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all border ${
                      studentTab === t.id
                        ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* ABA: MEUS TREINOS (100% ADAPTADOS AO GRUPO E À VAN) */}
            {studentTab === 'treinos' && (
              <div className="space-y-4">
                {workouts
                  .filter((w) => !w.grupoAlvo || w.grupoAlvo === 'Todos' || w.grupoAlvo === (activeStudent.grupo || 'Intermediário'))
                  .map((w) => {
                    const targetG = w.grupoAlvo || 'Todos';
                    const gStyle = GROUP_STYLES[targetG] || GROUP_STYLES.Todos;
                    const isDone = !!completedWorkouts[`${activeStudent.id}_${w.id}`];
                    const aq = renderSpeedPace(activeStudent.vanKmh, w.aquecimento.pctMin, w.aquecimento.pctMax);
                    const pr = renderSpeedPace(activeStudent.vanKmh, w.principal.pctMin, w.principal.pctMax);
                    const de = renderSpeedPace(activeStudent.vanKmh, w.desaquecimento.pctMin, w.desaquecimento.pctMax);
                    const splitFast = w.principal.tipo === 'tiro' ? calcSplitTime(w.principal.distanciaM, activeStudent.vanKmh * (w.principal.pctMax / 100)) : null;
                    const splitSlow = w.principal.tipo === 'tiro' ? calcSplitTime(w.principal.distanciaM, activeStudent.vanKmh * (w.principal.pctMin / 100)) : null;

                    return (
                      <div
                        key={w.id}
                        className={`bg-white rounded-2xl border p-5 sm:p-6 shadow-sm transition-all ${
                          isDone ? 'border-emerald-300 bg-emerald-50/20' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-black uppercase text-orange-600">{w.dia}</span>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${gStyle.badge}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${gStyle.dot}`} />
                                {targetG === 'Todos' ? 'Para Todos os Grupos' : `Exclusivo ${targetG}`}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
                                {w.categoria}
                              </span>
                            </div>
                            <h3 className="text-xl font-black text-slate-900 mt-1">{w.titulo}</h3>
                          </div>

                          <button
                            onClick={() =>
                              setCompletedWorkouts((prev) => ({
                                ...prev,
                                [`${activeStudent.id}_${w.id}`]: !isDone
                              }))
                            }
                            className={`flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
                              isDone
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {isDone ? 'Concluído' : 'Marcar como Feito'}
                          </button>
                        </div>

                        <div className="grid md:grid-cols-3 gap-3 text-xs">
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                            <p className="font-black uppercase text-slate-500">1. Aquecimento ({w.aquecimento.pctMin}%–{w.aquecimento.pctMax}%)</p>
                            <p className="text-slate-700 mt-1">{w.aquecimento.descricao}</p>
                            <p className="font-mono font-bold text-slate-900 mt-2">{aq.paceSlow}–{aq.paceFast}/km • {aq.vMin}–{aq.vMax} km/h</p>
                          </div>

                          <div className="bg-orange-50 border border-orange-200 rounded-xl p-3.5">
                            <p className="font-black uppercase text-orange-700">2. Principal ({w.principal.pctMin}%–{w.principal.pctMax}%)</p>
                            <p className="text-slate-800 font-semibold mt-1">
                              {w.principal.tipo === 'tiro'
                                ? `${w.principal.repeticoes}x ${w.principal.distanciaM}m • Rec: ${w.principal.recuperacao}`
                                : `Contínuo: ${(w.principal.distanciaM / 1000).toFixed(1)}km (${w.principal.duracaoMin} min)`}
                            </p>
                            <p className="font-mono font-black text-orange-700 mt-2 text-sm">{pr.paceSlow}–{pr.paceFast}/km</p>
                            <p className="text-orange-800/80 font-bold">{pr.vMin}–{pr.vMax} km/h</p>
                            {w.principal.tipo === 'tiro' && splitFast && (
                              <span className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 rounded bg-orange-200/80 text-orange-950 font-mono font-bold">
                                <Timer className="w-3 h-3" /> Tempo alvo/tiro: {splitFast}–{splitSlow}
                              </span>
                            )}
                          </div>

                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                            <p className="font-black uppercase text-slate-500">3. Desaquecimento ({w.desaquecimento.pctMin}%–{w.desaquecimento.pctMax}%)</p>
                            <p className="text-slate-700 mt-1">{w.desaquecimento.descricao}</p>
                            <p className="font-mono font-bold text-slate-900 mt-2">{de.paceSlow}–{de.paceFast}/km • {de.vMin}–{de.vMax} km/h</p>
                          </div>
                        </div>

                        {w.observacao && (
                          <p className="mt-3 text-xs text-slate-500 italic">Dica do Prof. Jhonatan: {w.observacao}</p>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

            {/* ABA: ZONAS Z1-Z5 */}
            {studentTab === 'zonas' && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {ZONES.map((z) => {
                  const sp = renderSpeedPace(activeStudent.vanKmh, z.minPct, z.maxPct);
                  return (
                    <div key={z.id} className={`rounded-2xl border p-5 ${z.softBg} ${z.border}`}>
                      <div className="flex items-center justify-between">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-black text-white ${z.color}`}>{z.id}</span>
                        <span className={`text-xs font-bold ${z.text}`}>{z.minPct}%–{z.maxPct}% VAN</span>
                      </div>
                      <h3 className={`text-lg font-black mt-2 ${z.text}`}>{z.name}</h3>
                      <p className="text-xs text-slate-600 mt-1">{z.desc}</p>
                      <div className="mt-4 pt-3 border-t border-black/5 flex items-baseline justify-between">
                        <span className="font-mono text-lg font-black text-slate-900">{sp.paceSlow}–{sp.paceFast}/km</span>
                        <span className="text-xs font-bold text-slate-600">{sp.vMin}–{sp.vMax} km/h</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ABA: CALCULADORA DE PACE */}
            {studentTab === 'calculadora' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm max-w-xl space-y-4">
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <Award className="w-5 h-5 text-orange-500" /> Calculadora Rápida de Pace
                </h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Distância (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={calcDistKm}
                      onChange={(e) => setCalcDistKm(Number(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Tempo (MM:SS ou HH:MM:SS)</label>
                    <input
                      type="text"
                      value={calcTimeStr}
                      onChange={(e) => setCalcTimeStr(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold"
                    />
                  </div>
                </div>
                {calcResult && (
                  <div className="bg-slate-900 text-white rounded-2xl p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-slate-400 font-bold uppercase">Pace Médio</p>
                      <p className="text-3xl font-black font-mono text-orange-400">{calcResult.pace} /km</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-400 font-bold uppercase">Velocidade</p>
                      <p className="text-2xl font-black">{calcResult.speedKmh} km/h</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* MODAL: NOVO ALUNO */}
      {showNewAlunoModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleAddAluno} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">Cadastrar Novo Aluno</h3>
              <button type="button" onClick={() => setShowNewAlunoModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Nome Completo</label>
                <input
                  type="text"
                  required
                  value={newAlunoForm.nome}
                  onChange={(e) => setNewAlunoForm({ ...newAlunoForm, nome: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Grupo de Treino *</label>
                <select
                  required
                  value={newAlunoForm.grupo}
                  onChange={(e) => setNewAlunoForm({ ...newAlunoForm, grupo: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900"
                >
                  {GROUPS.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Objetivo</label>
                <input
                  type="text"
                  value={newAlunoForm.objetivo}
                  onChange={(e) => setNewAlunoForm({ ...newAlunoForm, objetivo: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Tempo 3000m (MM:SS)</label>
                <input
                  type="text"
                  value={newAlunoForm.tempo3000m}
                  onChange={(e) => setNewAlunoForm({ ...newAlunoForm, tempo3000m: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewAlunoModal(false)} className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100">
                Cancelar
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold">
                Salvar Aluno
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: EDITAR / NOVO TREINO */}
      {editingWorkout && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveWorkout} className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">Configurar Treino (% da VAN)</h3>
              <button type="button" onClick={() => setEditingWorkout(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Dia</label>
                  <input
                    type="text"
                    required
                    value={editingWorkout.dia}
                    onChange={(e) => setEditingWorkout({ ...editingWorkout, dia: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Grupo-Alvo</label>
                  <select
                    value={editingWorkout.grupoAlvo || 'Todos'}
                    onChange={(e) => setEditingWorkout({ ...editingWorkout, grupoAlvo: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold text-slate-900"
                  >
                    {TARGET_GROUPS.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Categoria</label>
                  <input
                    type="text"
                    value={editingWorkout.categoria}
                    onChange={(e) => setEditingWorkout({ ...editingWorkout, categoria: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Título do Treino</label>
                <input
                  type="text"
                  required
                  value={editingWorkout.titulo}
                  onChange={(e) => setEditingWorkout({ ...editingWorkout, titulo: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Tipo</label>
                  <select
                    value={editingWorkout.principal.tipo}
                    onChange={(e) => setEditingWorkout({ ...editingWorkout, principal: { ...editingWorkout.principal, tipo: e.target.value } })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold"
                  >
                    <option value="tiro">Tiro</option>
                    <option value="continuo">Contínuo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Repetições</label>
                  <input
                    type="number"
                    value={editingWorkout.principal.repeticoes}
                    onChange={(e) => setEditingWorkout({ ...editingWorkout, principal: { ...editingWorkout.principal, repeticoes: Number(e.target.value) } })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Distância (m)</label>
                  <input
                    type="number"
                    value={editingWorkout.principal.distanciaM}
                    onChange={(e) => setEditingWorkout({ ...editingWorkout, principal: { ...editingWorkout.principal, distanciaM: Number(e.target.value) } })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">% VAN (Min–Max)</label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      value={editingWorkout.principal.pctMin}
                      onChange={(e) => setEditingWorkout({ ...editingWorkout, principal: { ...editingWorkout.principal, pctMin: Number(e.target.value) } })}
                      className="w-1/2 bg-white border border-slate-300 rounded-lg px-1.5 py-1.5 text-xs font-bold"
                    />
                    <input
                      type="number"
                      value={editingWorkout.principal.pctMax}
                      onChange={(e) => setEditingWorkout({ ...editingWorkout, principal: { ...editingWorkout.principal, pctMax: Number(e.target.value) } })}
                      className="w-1/2 bg-white border border-slate-300 rounded-lg px-1.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={editingWorkout.observacao}
                  onChange={(e) => setEditingWorkout({ ...editingWorkout, observacao: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingWorkout(null)} className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100">
                Cancelar
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold">
                Salvar Treino
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
