import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot
} from 'firebase/firestore';
import {
  Activity,
  Award,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  FileBarChart,
  Lock,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  X,
  Zap
} from 'lucide-react';

// ==========================================
// INICIALIZAÇÃO DO FIREBASE (NUVEM)
// ==========================================
const defaultFirebaseConfig = {
  apiKey: 'AIzaSyCcrjkFC9foxIA_bONi_DN_WEmogmZH2-0',
  authDomain: 'descoberto-runners.firebaseapp.com',
  projectId: 'descoberto-runners',
  storageBucket: 'descoberto-runners.firebasestorage.app',
  messagingSenderId: '671191199143',
  appId: '1:671191199143:web:68bd32194c788e29bc5a82',
  measurementId: 'G-LLSY92HXJS'
};
const firebaseConfig =
  typeof __firebase_config !== 'undefined' && __firebase_config
    ? JSON.parse(__firebase_config)
    : defaultFirebaseConfig;
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'descoberto-runners';

// ==========================================
// CONSTANTES E HELPERS DE VAN / PACE
// ==========================================

const COACH_PIN = '0113';

const GROUPS = ['Performance', 'Intermediário', 'Iniciante'];

const GROUP_STYLES = {
  Performance: 'bg-orange-100 text-orange-800 border-orange-200',
  Intermediário: 'bg-blue-100 text-blue-800 border-blue-200',
  Iniciante: 'bg-emerald-100 text-emerald-800 border-emerald-200'
};

const ZONES = [
  { id: 'Z1', name: 'Regenerativo / Aquec.', minPct: 65, maxPct: 70, color: 'bg-sky-500', desc: 'Trote bem leve, recuperação ativa' },
  { id: 'Z2', name: 'Rodagem Aeróbia (Base)', minPct: 70, maxPct: 80, color: 'bg-emerald-500', desc: 'Ritmo confortável, conversa frases' },
  { id: 'Z3', name: 'Tempo Run / Ritmo', minPct: 80, maxPct: 88, color: 'bg-amber-500', desc: 'Ritmo firme e constante' },
  { id: 'Z4', name: 'Limiar Anaeróbio', minPct: 88, maxPct: 94, color: 'bg-orange-500', desc: 'Esforço alto, sustentável por ~30-45min' },
  { id: 'Z5', name: 'Intervalado / VO₂max', minPct: 95, maxPct: 105, color: 'bg-rose-500', desc: 'Tiros curtos/médios perto da VAN' }
];

function parseTimeToSeconds(timeStr) {
  if (!timeStr) return 0;
  const parts = String(timeStr).trim().split(':').map(Number);
  if (parts.some(isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function formatSecondsToPace(secPerKm) {
  if (!secPerKm || !isFinite(secPerKm) || secPerKm <= 0) return '--:--';
  const total = Math.round(secPerKm);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function kmhToPace(kmh) {
  if (!kmh || kmh <= 0) return '--:--';
  return formatSecondsToPace(3600 / kmh);
}

function getSuggestedVanFactor(distanceM, seconds) {
  if (!seconds || !distanceM) return 96;
  const mins = seconds / 60;
  if (distanceM <= 3000) {
    if (mins <= 11) return 100;
    if (mins <= 13) return 97;
    if (mins <= 16) return 95;
    return 93;
  }
  if (distanceM <= 5000) return 91;
  if (distanceM <= 10000) return 86;
  if (distanceM <= 15000) return 82;
  return 79;
}

function calcSplitTime(kmh, pctVan, meters) {
  const targetKmh = kmh * (pctVan / 100);
  if (!targetKmh || targetKmh <= 0) return '--:--';
  const mps = targetKmh / 3.6;
  return formatSecondsToPace(meters / mps);
}

// ==========================================
// DADOS INICIAIS DE EXEMPLO
// ==========================================

const INITIAL_ATHLETES = [
  {
    id: 'a_1',
    nome: 'Marcilene Toledo',
    telefone: '(32) 99999-1001',
    grupo: 'Intermediário',
    objetivo: 'Ranking G10 - 5km',
    tempo3000m: '15:30',
    vanKmh: 12.22,
    pin: '1234',
    metodoPredicao: 'Teste 3000m (95%)',
    dataAvaliacao: '2026-12-01',
    status: 'aprovado',
    historicoAvaliacoes: []
  },
  {
    id: 'a_2',
    nome: 'Leandro de Paula',
    telefone: '(32) 99999-1002',
    grupo: 'Performance',
    objetivo: 'Baixar 5km para sub 20',
    tempo3000m: '11:45',
    vanKmh: 15.79,
    pin: '1234',
    metodoPredicao: 'Teste 3000m (97%)',
    dataAvaliacao: '2026-12-05',
    status: 'aprovado',
    historicoAvaliacoes: []
  },
  {
    id: 'a_3',
    nome: 'Ana Paula Costa',
    telefone: '(32) 99999-1003',
    grupo: 'Iniciante',
    objetivo: 'Completar primeiros 5km',
    tempo3000m: '19:30',
    vanKmh: 9.93,
    pin: '1234',
    metodoPredicao: 'Teste 3000m (93%)',
    dataAvaliacao: '2026-12-10',
    status: 'aprovado',
    historicoAvaliacoes: []
  },
  {
    id: 'a_4',
    nome: 'Alessandra Ravagnani',
    telefone: '(32) 99999-1004',
    grupo: 'Intermediário',
    objetivo: 'Evoluir nos 10km',
    tempo3000m: '16:10',
    vanKmh: 11.72,
    pin: '',
    metodoPredicao: 'Teste 3000m (95%)',
    dataAvaliacao: '2026-12-12',
    status: 'aprovado',
    historicoAvaliacoes: []
  }
];

const INITIAL_WORKOUTS = [
  {
    id: 'w_1',
    dia: 'Terça-feira',
    titulo: 'Tiros de VO₂max na Pista',
    grupoAlvo: 'Performance',
    tipo: 'Intervalado',
    pctVan: 98,
    tiroMetros: 1000,
    descricao: 'Aquecimento 10min Z1 + 6x 1000m forte (rec. 2min trote leve) + 8min desaquecimento.'
  },
  {
    id: 'w_2',
    dia: 'Terça-feira',
    titulo: 'Fartlek / Intervalado Leve',
    grupoAlvo: 'Intermediário',
    tipo: 'Intervalado',
    pctVan: 94,
    tiroMetros: 400,
    descricao: 'Aquecimento 10min Z1 + 6x 400m moderado/forte (rec. 90s caminhando/trote) + 8min Z1.'
  },
  {
    id: 'w_3',
    dia: 'Quinta-feira',
    titulo: 'Rodagem Aeróbia de Base',
    grupoAlvo: 'Todos',
    tipo: 'Rodagem',
    pctVan: 75,
    tiroMetros: 1000,
    descricao: '30 a 45 min contínuos em ritmo confortável, focando na respiração e cadência.'
  },
  {
    id: 'w_4',
    dia: 'Sábado',
    titulo: 'Longão da Equipe (Praça)',
    grupoAlvo: 'Iniciante',
    tipo: 'Longão',
    pctVan: 70,
    tiroMetros: 1000,
    descricao: 'Alternar 4min de trote leve com 1min de caminhada por 35 minutos totais.'
  }
];

const INITIAL_RACES = [
  {
    id: 'r_1',
    nome: '1ª Etapa Ranking G10 — Descoberto',
    data: '2027-01-24',
    cidade: 'Descoberto / MG',
    distancias: '5km / Caminhada 3km',
    categoria: 'Etapa G10'
  },
  {
    id: 'r_2',
    nome: '2ª Etapa Ranking G10 — São João Nepomuceno',
    data: '2027-02-21',
    cidade: 'São João Nepomuceno / MG',
    distancias: '5km / 10km',
    categoria: 'Etapa G10'
  }
];

// ==========================================
// COMPONENTE PRINCIPAL
// ==========================================

export default function App() {
  const [role, setRole] = useState('inicio'); // 'inicio' | 'aluno' | 'professor'
  const [coachTab, setCoachTab] = useState('alunos'); // 'alunos' | 'van' | 'treinos' | 'provas'
  const [studentTab, setStudentTab] = useState('treinos'); // 'treinos' | 'zonas' | 'provas'

  const [user, setUser] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);

  const [athletes, setAthletes] = useState(INITIAL_ATHLETES);
  const [workouts, setWorkouts] = useState(INITIAL_WORKOUTS);
  const [races, setRaces] = useState(INITIAL_RACES);
  const [completedWorkouts, setCompletedWorkouts] = useState({});

  // 1) Autenticação primeiro (antes de qualquer leitura/escrita na nuvem)
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Erro na autenticação:', err);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  // 2) Sincronização em tempo real com o Firestore
  useEffect(() => {
    if (!user) return;

    const athletesCol = collection(db, 'artifacts', appId, 'public', 'data', 'athletes');
    const workoutsCol = collection(db, 'artifacts', appId, 'public', 'data', 'workouts');
    const racesCol = collection(db, 'artifacts', appId, 'public', 'data', 'races');
    const completionsCol = collection(db, 'artifacts', appId, 'public', 'data', 'completions');

    const unsubAthletes = onSnapshot(
      athletesCol,
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setAthletes(list);
        }
        setCloudReady(true);
      },
      (err) => {
        console.error('Erro ao carregar alunos:', err);
        setCloudReady(true);
      }
    );

    const unsubWorkouts = onSnapshot(
      workoutsCol,
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setWorkouts(list);
        }
      },
      (err) => console.error('Erro ao carregar treinos:', err)
    );

    const unsubRaces = onSnapshot(
      racesCol,
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (a.data || '').localeCompare(b.data || ''));
          setRaces(list);
        }
      },
      (err) => console.error('Erro ao carregar provas:', err)
    );

    const unsubCompletions = onSnapshot(
      completionsCol,
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => {
          map[d.id] = !!d.data()?.done;
        });
        setCompletedWorkouts(map);
      },
      (err) => console.error('Erro ao carregar conclusões:', err)
    );

    return () => {
      unsubAthletes();
      unsubWorkouts();
      unsubRaces();
      unsubCompletions();
    };
  }, [user]);

  // Toast de feedback
  const [toast, setToast] = useState('');
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  // Estados de login do Professor (senha: 0113)
  const [showCoachModal, setShowCoachModal] = useState(false);
  const [coachPinInput, setCoachPinInput] = useState('');
  const [coachPinError, setCoachPinError] = useState('');

  const handleOpenCoachArea = () => {
    setCoachPinInput('');
    setCoachPinError('');
    setShowCoachModal(true);
  };

  const handleCoachLogin = (e) => {
    e.preventDefault();
    if (coachPinInput.trim() === COACH_PIN) {
      setShowCoachModal(false);
      setCoachPinInput('');
      setCoachPinError('');
      setRole('professor');
    } else {
      setCoachPinError('Senha incorreta. Tente novamente.');
    }
  };

  // Estados de login e autocadastro do Aluno
  const [studentLoginId, setStudentLoginId] = useState('');
  const [studentLoginPin, setStudentLoginPin] = useState('');
  const [studentLoginError, setStudentLoginError] = useState('');
  const [activeStudentId, setActiveStudentId] = useState(INITIAL_ATHLETES[0].id);

  const [selfRegForm, setSelfRegForm] = useState({
    nome: '',
    telefone: '',
    objetivo: '',
    tempo3000m: '',
    grupo: 'Iniciante',
    pin: ''
  });
  const [selfRegSuccessName, setSelfRegSuccessName] = useState('');

  // Estados de busca, filtros e formulários do Professor
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('Todos');
  const [reportMonth, setReportMonth] = useState(new Date().toISOString().slice(0, 7));

  const [vanAthleteId, setVanAthleteId] = useState(INITIAL_ATHLETES[0].id);
  const [vanDistance, setVanDistance] = useState(3000);
  const [vanTime, setVanTime] = useState(INITIAL_ATHLETES[0].tempo3000m || '15:30');
  const [vanFactor, setVanFactor] = useState(95);

  const [workoutForm, setWorkoutForm] = useState({
    dia: 'Terça-feira',
    titulo: '',
    grupoAlvo: 'Todos',
    tipo: 'Intervalado',
    pctVan: 95,
    tiroMetros: 1000,
    descricao: ''
  });

  const [raceForm, setRaceForm] = useState({
    nome: '',
    data: '',
    cidade: 'Descoberto / MG',
    distancias: '5km / 10km',
    categoria: 'Etapa G10'
  });

  // Listas e cálculos derivados
  const approvedAthletes = useMemo(
    () => athletes.filter((a) => a.status !== 'pendente'),
    [athletes]
  );

  const pendingAthletes = useMemo(
    () => athletes.filter((a) => a.status === 'pendente'),
    [athletes]
  );

  const activeStudent = useMemo(
    () =>
      approvedAthletes.find((a) => a.id === activeStudentId) ||
      approvedAthletes[0] ||
      null,
    [approvedAthletes, activeStudentId]
  );

  const selectedVanAthlete = useMemo(
    () =>
      approvedAthletes.find((a) => a.id === vanAthleteId) ||
      approvedAthletes[0] ||
      null,
    [approvedAthletes, vanAthleteId]
  );

  const testSeconds = parseTimeToSeconds(vanTime);
  const testSpeedKmh = testSeconds > 0 ? (Number(vanDistance) / testSeconds) * 3.6 : 0;
  const predictedVanKmh = vanFactor > 0 ? testSpeedKmh / (vanFactor / 100) : 0;

  const handleSelfRegister = async (e) => {
    e.preventDefault();
    if (!selfRegForm.nome.trim()) return;
    if (!/^\d{4}$/.test(selfRegForm.pin.trim())) {
      showToast('A senha do aluno deve ter exatamente 4 dígitos numéricos.');
      return;
    }
    const tempo = selfRegForm.tempo3000m.trim() || '18:00';
    const sec = parseTimeToSeconds(tempo) || 1080;
    const speed = (3000 / sec) * 3.6;
    const factor = getSuggestedVanFactor(3000, sec);
    const van = Number((speed / (factor / 100)).toFixed(2));
    const newId = `a_${Date.now()}`;
    const novo = {
      id: newId,
      nome: selfRegForm.nome.trim(),
      telefone: selfRegForm.telefone.trim(),
      grupo: selfRegForm.grupo || 'Iniciante',
      objetivo: selfRegForm.objetivo.trim() || 'Saúde e Evolução',
      tempo3000m: selfRegForm.tempo3000m.trim() || '',
      vanKmh: van,
      pin: selfRegForm.pin.trim(),
      metodoPredicao: selfRegForm.tempo3000m.trim()
        ? `Auto-informado 3000m (${factor}%)`
        : 'Aguardando teste',
      dataAvaliacao: new Date().toISOString().split('T')[0],
      status: 'pendente',
      historicoAvaliacoes: []
    };
    setAthletes((prev) => [novo, ...prev]);
    if (user) {
      try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'athletes', newId), novo);
      } catch (err) {
        console.error('Erro ao salvar aluno na nuvem:', err);
      }
    }
    setSelfRegSuccessName(novo.nome);
    setSelfRegForm({ nome: '', telefone: '', objetivo: '', tempo3000m: '', grupo: 'Iniciante', pin: '' });
    showToast('Cadastro enviado e salvo na nuvem! Aguarde a aprovação do professor.');
  };

  const handleStudentLogin = async (e) => {
    e.preventDefault();
    const chosenId = studentLoginId || approvedAthletes[0]?.id;
    const athlete = approvedAthletes.find((a) => a.id === chosenId);
    if (!athlete) {
      setStudentLoginError('Selecione um aluno válido.');
      return;
    }
    const inputPin = studentLoginPin.trim();
    if (!/^\d{4}$/.test(inputPin)) {
      setStudentLoginError('Digite sua senha de 4 dígitos numéricos.');
      return;
    }
    if (athlete.pin && athlete.pin !== inputPin) {
      setStudentLoginError('Senha incorreta. Tente novamente ou peça ao professor para resetar.');
      return;
    }
    if (!athlete.pin) {
      setAthletes((prev) =>
        prev.map((a) => (a.id === athlete.id ? { ...a, pin: inputPin } : a))
      );
      if (user) {
        try {
          await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athlete.id), {
            pin: inputPin
          });
        } catch (err) {
          console.error('Erro ao salvar PIN na nuvem:', err);
        }
      }
      showToast('PIN de 4 dígitos criado e salvo na nuvem!');
    }
    setActiveStudentId(athlete.id);
    setStudentLoginPin('');
    setStudentLoginError('');
    setRole('aluno');
  };

  const handleApproveAthlete = async (id, grupoEscolhido) => {
    const target = athletes.find((a) => a.id === id);
    const grupo = grupoEscolhido || target?.grupo || 'Intermediário';
    setAthletes((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: 'aprovado', grupo } : a))
    );
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', id),
          { ...(target || {}), id, status: 'aprovado', grupo },
          { merge: true }
        );
      } catch (err) {
        console.error('Erro ao aprovar aluno na nuvem:', err);
      }
    }
    showToast('Aluno aprovado e liberado na nuvem!');
  };

  const handleRejectAthlete = async (id) => {
    setAthletes((prev) => prev.filter((a) => a.id !== id));
    if (user) {
      try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'athletes', id));
      } catch (err) {
        console.error('Erro ao remover aluno na nuvem:', err);
      }
    }
    showToast('Solicitação removida.');
  };

  const handleChangeGroup = async (id, novoGrupo) => {
    const target = athletes.find((a) => a.id === id);
    setAthletes((prev) =>
      prev.map((a) => (a.id === id ? { ...a, grupo: novoGrupo } : a))
    );
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', id),
          { ...(target || {}), id, grupo: novoGrupo },
          { merge: true }
        );
      } catch (err) {
        console.error('Erro ao atualizar grupo na nuvem:', err);
      }
    }
    showToast(`Grupo atualizado para ${novoGrupo}.`);
  };

  const handleResetStudentPin = async (athleteId) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target) return;
    setAthletes((prev) =>
      prev.map((a) => (a.id === athleteId ? { ...a, pin: '' } : a))
    );
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
          { ...target, pin: '' },
          { merge: true }
        );
      } catch (err) {
        console.error('Erro ao resetar PIN na nuvem:', err);
      }
    }
    showToast(`Senha de ${target.nome} resetada! No próximo acesso ele(a) cria uma nova.`);
  };

  const handleSelectVanAthlete = (id) => {
    setVanAthleteId(id);
    const a = athletes.find((item) => item.id === id);
    if (a && a.tempo3000m) {
      setVanDistance(3000);
      setVanTime(a.tempo3000m);
      setVanFactor(getSuggestedVanFactor(3000, parseTimeToSeconds(a.tempo3000m)));
    }
  };

  const handleApplyVan = async () => {
    if (!selectedVanAthlete || predictedVanKmh <= 0) return;
    const rounded = Number(predictedVanKmh.toFixed(2));
    const hoje = new Date().toISOString().split('T')[0];
    const entry = {
      data: hoje,
      distancia: vanDistance,
      tempo: vanTime,
      vanKmh: rounded,
      fator: vanFactor
    };
    const updatedFields = {
      vanKmh: rounded,
      tempo3000m: Number(vanDistance) === 3000 ? vanTime : selectedVanAthlete.tempo3000m,
      metodoPredicao: `Teste ${vanDistance}m (${vanFactor}%)`,
      dataAvaliacao: hoje,
      historicoAvaliacoes: [entry, ...(selectedVanAthlete.historicoAvaliacoes || [])]
    };
    setAthletes((prev) =>
      prev.map((a) => (a.id !== selectedVanAthlete.id ? a : { ...a, ...updatedFields }))
    );
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', selectedVanAthlete.id),
          { ...selectedVanAthlete, ...updatedFields },
          { merge: true }
        );
      } catch (err) {
        console.error('Erro ao salvar VAN na nuvem:', err);
      }
    }
    showToast(`VAN de ${selectedVanAthlete.nome} atualizada para ${rounded} km/h!`);
  };

  const handleAddWorkout = async (e) => {
    e.preventDefault();
    if (!workoutForm.titulo.trim()) return;
    const newId = `w_${Date.now()}`;
    const novo = {
      id: newId,
      ...workoutForm,
      titulo: workoutForm.titulo.trim(),
      pctVan: Number(workoutForm.pctVan) || 80,
      tiroMetros: Number(workoutForm.tiroMetros) || 1000
    };
    setWorkouts((prev) => [novo, ...prev]);
    if (user) {
      try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'workouts', newId), novo);
      } catch (err) {
        console.error('Erro ao salvar treino na nuvem:', err);
      }
    }
    setWorkoutForm({
      dia: 'Terça-feira',
      titulo: '',
      grupoAlvo: 'Todos',
      tipo: 'Intervalado',
      pctVan: 95,
      tiroMetros: 1000,
      descricao: ''
    });
    showToast('Treino prescrito e salvo na nuvem!');
  };

  const handleDeleteWorkout = async (id) => {
    setWorkouts((prev) => prev.filter((w) => w.id !== id));
    if (user) {
      try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'workouts', id));
      } catch (err) {
        console.error('Erro ao remover treino na nuvem:', err);
      }
    }
    showToast('Treino removido.');
  };

  const handleAddRace = async (e) => {
    e.preventDefault();
    if (!raceForm.nome.trim() || !raceForm.data) return;
    const newId = `r_${Date.now()}`;
    const nova = {
      id: newId,
      ...raceForm,
      nome: raceForm.nome.trim()
    };
    setRaces((prev) => [nova, ...prev].sort((a, b) => a.data.localeCompare(b.data)));
    if (user) {
      try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'races', newId), nova);
      } catch (err) {
        console.error('Erro ao salvar prova na nuvem:', err);
      }
    }
    setRaceForm({
      nome: '',
      data: '',
      cidade: 'Descoberto / MG',
      distancias: '5km / 10km',
      categoria: 'Etapa G10'
    });
    showToast('Prova adicionada e salva na nuvem!');
  };

  const handleDeleteRace = async (id) => {
    setRaces((prev) => prev.filter((r) => r.id !== id));
    if (user) {
      try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'races', id));
      } catch (err) {
        console.error('Erro ao remover prova na nuvem:', err);
      }
    }
    showToast('Prova removida do calendário.');
  };

  const toggleWorkoutDone = async (workoutId) => {
    if (!activeStudent) return;
    const key = `${activeStudent.id}_${workoutId}`;
    const newValue = !completedWorkouts[key];
    setCompletedWorkouts((prev) => ({
      ...prev,
      [key]: newValue
    }));
    if (user) {
      try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'completions', key), {
          athleteId: activeStudent.id,
          workoutId,
          done: newValue,
          updatedAt: new Date().toISOString()
        });
      } catch (err) {
        console.error('Erro ao salvar conclusão na nuvem:', err);
      }
    }
  };

  // Exporta relatório mensal de frequência em CSV (compatível com Excel/Google Sheets)
  const handleExportMonthlyCSV = () => {
    const header = ['Mes', 'Atleta', 'Grupo', 'VAN (km/h)', 'Treinos Disponiveis', 'Treinos Concluidos', 'Frequencia (%)'];
    const rows = approvedAthletes.map((a) => {
      const available = workouts.filter((w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === a.grupo);
      const doneCount = available.filter((w) => !!completedWorkouts[`${a.id}_${w.id}`]).length;
      const pct = available.length > 0 ? Math.round((doneCount / available.length) * 100) : 0;
      return [
        reportMonth,
        `"${a.nome.replace(/"/g, '""')}"`,
        a.grupo,
        a.vanKmh,
        available.length,
        doneCount,
        `${pct}%`
      ].join(';');
    });

    const csvContent = '\uFEFF' + [header.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `frequencia_descoberto_runners_${reportMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Relatório de ${reportMonth} exportado com sucesso!`);
  };

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* HEADER */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <button
            onClick={() => setRole('inicio')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow-sm">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-tight leading-none">
                Descoberto Runners
              </h1>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                Assessoria de Corrida • Prof. Jhonatan
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                cloudReady
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  cloudReady ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                }`}
              />
              {cloudReady ? 'Nuvem ativa' : 'Conectando...'}
            </span>
            {role !== 'professor' ? (
              <button
                onClick={handleOpenCoachArea}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Lock className="w-3.5 h-3.5 text-orange-400" />
                <span>Professor</span>
              </button>
            ) : (
              <button
                onClick={() => setRole('inicio')}
                className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 text-rose-200 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair / Bloquear</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MODAL SENHA DO PROFESSOR */}
      {showCoachModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-orange-500" />
                <h2 className="text-base font-black text-slate-900">Área do Professor</h2>
              </div>
              <button
                onClick={() => setShowCoachModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCoachLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Digite a senha de acesso
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  value={coachPinInput}
                  onChange={(e) => {
                    setCoachPinInput(e.target.value);
                    setCoachPinError('');
                  }}
                  placeholder="••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-3 text-center text-xl font-mono font-black tracking-widest focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                {coachPinError && (
                  <p className="text-xs font-bold text-rose-600 mt-1.5">{coachPinError}</p>
                )}
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black transition-all"
              >
                Desbloquear Painel
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CONTEÚDO PRINCIPAL */}
      <main className="max-w-5xl mx-auto px-4 py-6">
        {/* ======================== TELA INICIAL ======================== */}
        {role === 'inicio' && (
          <div className="space-y-6">
            <div className="text-center max-w-xl mx-auto py-2">
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                Bem-vindo à Descoberto Runners
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Acesse seus treinos individualizados pela VAN ou faça seu cadastro para entrar na equipe.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-6 items-start">
              {/* CARD 1: JÁ SOU ALUNO */}
              <form
                onSubmit={handleStudentLogin}
                className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900">Já sou aluno</h3>
                    <p className="text-xs text-slate-500">
                      Selecione seu nome e digite sua senha de 4 dígitos.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Seu Nome (Alunos Aprovados)
                  </label>
                  <select
                    value={studentLoginId || approvedAthletes[0]?.id || ''}
                    onChange={(e) => {
                      setStudentLoginId(e.target.value);
                      setStudentLoginError('');
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900"
                  >
                    {approvedAthletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} — Grupo {a.grupo || 'Intermediário'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Senha de 4 dígitos (PIN)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={studentLoginPin}
                    onChange={(e) => {
                      setStudentLoginPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setStudentLoginError('');
                    }}
                    placeholder="••••"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-center text-lg font-mono font-black tracking-widest"
                  />
                  {studentLoginError && (
                    <p className="text-xs font-bold text-rose-600 mt-1.5">{studentLoginError}</p>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black transition-all"
                >
                  Acessar Meus Treinos
                </button>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>É o treinador?</span>
                  <button
                    type="button"
                    onClick={handleOpenCoachArea}
                    className="inline-flex items-center gap-1 font-bold text-orange-600 hover:text-orange-700"
                  >
                    <Lock className="w-3.5 h-3.5" /> Entrar na Área do Professor
                  </button>
                </div>
              </form>

              {/* CARD 2: AUTOCADASTRO */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                    <UserPlus className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900">Quero me cadastrar</h3>
                    <p className="text-xs text-slate-500">
                      Preencha seus dados para passar pela aprovação do professor.
                    </p>
                  </div>
                </div>

                {selfRegSuccessName ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                    <p className="text-sm font-black text-emerald-900">
                      Cadastro enviado, {selfRegSuccessName}!
                    </p>
                    <p className="text-xs text-emerald-700">
                      Agora é só aguardar o Prof. Jhonatan aprovar sua entrada no painel dele.
                    </p>
                    <button
                      onClick={() => setSelfRegSuccessName('')}
                      className="mt-2 px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                    >
                      Cadastrar outra pessoa
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSelfRegister} className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                        Nome completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={selfRegForm.nome}
                        onChange={(e) => setSelfRegForm({ ...selfRegForm, nome: e.target.value })}
                        placeholder="Ex.: Maria Silva"
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                          WhatsApp / Telefone
                        </label>
                        <input
                          type="text"
                          value={selfRegForm.telefone}
                          onChange={(e) =>
                            setSelfRegForm({ ...selfRegForm, telefone: e.target.value })
                          }
                          placeholder="(32) 99999-0000"
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                          Tempo 3000m (opcional)
                        </label>
                        <input
                          type="text"
                          value={selfRegForm.tempo3000m}
                          onChange={(e) =>
                            setSelfRegForm({ ...selfRegForm, tempo3000m: e.target.value })
                          }
                          placeholder="Ex.: 16:30"
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                          Objetivo
                        </label>
                        <input
                          type="text"
                          value={selfRegForm.objetivo}
                          onChange={(e) =>
                            setSelfRegForm({ ...selfRegForm, objetivo: e.target.value })
                          }
                          placeholder="Ex.: Completar 5km"
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                          Crie sua senha (4 dígitos) *
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          required
                          value={selfRegForm.pin}
                          onChange={(e) =>
                            setSelfRegForm({
                              ...selfRegForm,
                              pin: e.target.value.replace(/\D/g, '').slice(0, 4)
                            })
                          }
                          placeholder="Ex.: 1234"
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-mono font-bold tracking-widest"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-black shadow-md shadow-orange-500/20"
                    >
                      Enviar Cadastro para Aprovação
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ======================== VISÃO DO ALUNO ======================== */}
        {role === 'aluno' && activeStudent && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-black text-slate-900">
                    Olá, {activeStudent.nome}!
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                      GROUP_STYLES[activeStudent.grupo] || GROUP_STYLES.Intermediário
                    }`}
                  >
                    {activeStudent.grupo}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  VAN Atual:{' '}
                  <strong className="text-slate-900">{activeStudent.vanKmh} km/h</strong> (Pace{' '}
                  {kmhToPace(activeStudent.vanKmh)}/km) • {activeStudent.objetivo}
                </p>
              </div>
              <button
                onClick={() => {
                  setActiveStudentId(activeStudent.id);
                  setRole('inicio');
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
              >
                <LogOut className="w-3.5 h-3.5" /> Sair do meu perfil
              </button>
            </div>

            {/* Abas do Aluno */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {[
                { id: 'treinos', label: 'Meus Treinos', icon: Activity },
                { id: 'zonas', label: 'Minhas Zonas (VAN)', icon: TrendingUp },
                { id: 'provas', label: 'Calendário G10', icon: Calendar }
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setStudentTab(t.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 whitespace-nowrap transition-all ${
                    studentTab === t.id
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <t.icon className="w-4 h-4" />
                  {t.label}
                </button>
              ))}
            </div>

            {/* TREINOS DO ALUNO */}
            {studentTab === 'treinos' && (
              <div className="grid sm:grid-cols-2 gap-4">
                {workouts
                  .filter((w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === activeStudent.grupo)
                  .map((w) => {
                    const targetKmh = activeStudent.vanKmh * (w.pctVan / 100);
                    const done = !!completedWorkouts[`${activeStudent.id}_${w.id}`];
                    return (
                      <div
                        key={w.id}
                        className={`bg-white border rounded-2xl p-5 shadow-sm transition-all ${
                          done ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[11px] font-black uppercase text-orange-600">
                              {w.dia} • {w.tipo}
                            </span>
                            <h3 className="text-base font-black text-slate-900 mt-0.5">
                              {w.titulo}
                            </h3>
                          </div>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold">
                            {w.pctVan}% VAN
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-2">{w.descricao}</p>

                        <div className="mt-4 grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                          <div>
                            <p className="text-[10px] font-bold uppercase text-slate-400">
                              Velocidade
                            </p>
                            <p className="text-sm font-black text-slate-900">
                              {targetKmh.toFixed(1)} km/h
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-bold uppercase text-slate-400">Pace</p>
                            <p className="text-sm font-black text-emerald-700">
                              {kmhToPace(targetKmh)}/km
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-bold uppercase text-slate-400">
                              Tiro {w.tiroMetros}m
                            </p>
                            <p className="text-sm font-black text-orange-600">
                              {calcSplitTime(activeStudent.vanKmh, w.pctVan, w.tiroMetros)}
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={() => toggleWorkoutDone(w.id)}
                          className={`mt-4 w-full py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                            done
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 hover:bg-slate-800 text-white'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {done ? 'Treino Concluído!' : 'Marcar como Concluído'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}

            {/* ZONAS DO ALUNO */}
            {studentTab === 'zonas' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                <h3 className="text-base font-black text-slate-900">
                  Suas Zonas de Treino (Base VAN {activeStudent.vanKmh} km/h)
                </h3>
                <div className="space-y-2.5">
                  {ZONES.map((z) => {
                    const minKmh = activeStudent.vanKmh * (z.minPct / 100);
                    const maxKmh = activeStudent.vanKmh * (z.maxPct / 100);
                    return (
                      <div
                        key={z.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-10 h-10 rounded-xl ${z.color} text-white font-black text-xs flex items-center justify-center shrink-0`}
                          >
                            {z.id}
                          </span>
                          <div>
                            <p className="text-sm font-black text-slate-900">{z.name}</p>
                            <p className="text-xs text-slate-500">
                              {z.minPct}%–{z.maxPct}% da VAN • {z.desc}
                            </p>
                          </div>
                        </div>
                        <div className="text-left sm:text-right pl-13 sm:pl-0">
                          <p className="text-sm font-black text-slate-900">
                            {kmhToPace(maxKmh)} – {kmhToPace(minKmh)} /km
                          </p>
                          <p className="text-xs text-slate-500">
                            {minKmh.toFixed(1)} – {maxKmh.toFixed(1)} km/h
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* CALENDÁRIO DO ALUNO */}
            {studentTab === 'provas' && (
              <div className="grid sm:grid-cols-2 gap-4">
                {races.map((r) => (
                  <div
                    key={r.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm"
                  >
                    <span className="px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-700 text-[11px] font-bold">
                      {r.categoria}
                    </span>
                    <h3 className="text-base font-black text-slate-900 mt-2">{r.nome}</h3>
                    <div className="mt-2 space-y-1 text-xs text-slate-600">
                      <p className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" /> {r.data}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" /> {r.cidade}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-slate-400" /> {r.distancias}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ======================== ÁREA DO PROFESSOR ======================== */}
        {role === 'professor' && (
          <div className="space-y-6">
            {/* Abas do Professor */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {[
                { id: 'alunos', label: `Alunos & Grupos (${approvedAthletes.length})`, icon: Users },
                { id: 'van', label: 'Avaliação & VAN', icon: TrendingUp },
                { id: 'treinos', label: 'Prescrição & Grupos', icon: Activity },
                { id: 'provas', label: 'Provas & G10', icon: Calendar },
                { id: 'relatorios', label: 'Relatórios & Frequência', icon: FileBarChart }
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setCoachTab(t.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 whitespace-nowrap transition-all ${
                    coachTab === t.id
                      ? 'bg-orange-500 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <t.icon className="w-4 h-4" />
                  {t.label}
                </button>
              ))}
            </div>

            {/* ABA 1: ALUNOS & GRUPOS */}
            {coachTab === 'alunos' && (
              <div className="space-y-5">
                {pendingAthletes.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-3">
                    <h3 className="text-sm font-black text-amber-900 flex items-center gap-2">
                      <UserPlus className="w-4 h-4" />
                      Cadastros Pendentes de Aprovação ({pendingAthletes.length})
                    </h3>
                    <div className="space-y-2">
                      {pendingAthletes.map((p) => (
                        <div
                          key={p.id}
                          className="bg-white border border-amber-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-black text-slate-900">{p.nome}</p>
                            <p className="text-xs text-slate-500">
                              {p.telefone || 'Sem telefone'} • {p.objetivo}
                              {p.tempo3000m ? ` • 3000m: ${p.tempo3000m}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {GROUPS.map((g) => (
                              <button
                                key={g}
                                onClick={() => handleApproveAthlete(p.id, g)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                              >
                                Aprovar ({g})
                              </button>
                            ))}
                            <button
                              onClick={() => handleRejectAthlete(p.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 text-xs font-bold"
                            >
                              Recusar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar atleta..."
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-sm"
                      />
                    </div>
                    <div className="flex gap-1.5 flex-wrap">
                      {['Todos', ...GROUPS].map((g) => (
                        <button
                          key={g}
                          onClick={() => setGroupFilter(g)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                            groupFilter === g
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-black uppercase text-slate-400">
                          <th className="px-4 py-2.5">Atleta</th>
                          <th className="px-4 py-2.5">Grupo</th>
                          <th className="px-4 py-2.5">VAN / Pace</th>
                          <th className="px-4 py-2.5 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {approvedAthletes
                          .filter((a) => groupFilter === 'Todos' || a.grupo === groupFilter)
                          .filter((a) =>
                            a.nome.toLowerCase().includes(searchQuery.toLowerCase())
                          )
                          .map((a) => (
                            <tr key={a.id} className="hover:bg-slate-50">
                              <td className="px-4 py-3">
                                <p className="font-bold text-slate-900">{a.nome}</p>
                                <p className="text-xs text-slate-500">
                                  {a.objetivo} • PIN:{' '}
                                  {a.pin ? 'Definido' : 'Criar no 1º acesso'}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <select
                                  value={a.grupo}
                                  onChange={(e) => handleChangeGroup(a.id, e.target.value)}
                                  className={`px-2 py-1 rounded-lg text-xs font-bold border ${
                                    GROUP_STYLES[a.grupo] || GROUP_STYLES.Intermediário
                                  }`}
                                >
                                  {GROUPS.map((g) => (
                                    <option key={g} value={g}>
                                      {g}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-black text-slate-900">{a.vanKmh} km/h</p>
                                <p className="text-xs text-slate-500">
                                  {kmhToPace(a.vanKmh)}/km
                                </p>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    onClick={() => handleResetStudentPin(a.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-xs font-bold text-amber-800 border border-amber-200"
                                    title="Resetar senha de 4 dígitos do aluno"
                                  >
                                    Resetar PIN
                                  </button>
                                  <button
                                    onClick={() => {
                                      handleSelectVanAthlete(a.id);
                                      setCoachTab('van');
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800"
                                  >
                                    Avaliar VAN
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ABA 2: AVALIAÇÃO & VAN */}
            {coachTab === 'van' && selectedVanAthlete && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
                <div>
                  <h3 className="text-lg font-black text-slate-900">
                    Predição de VAN (Teste de 3000m ou Provas)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Informe o resultado do teste e salve para adaptar todos os treinos do atleta.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Atleta
                    </label>
                    <select
                      value={vanAthleteId}
                      onChange={(e) => handleSelectVanAthlete(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold"
                    >
                      {approvedAthletes.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Distância (m)
                    </label>
                    <select
                      value={vanDistance}
                      onChange={(e) => {
                        const d = Number(e.target.value);
                        setVanDistance(d);
                        setVanFactor(getSuggestedVanFactor(d, parseTimeToSeconds(vanTime)));
                      }}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold"
                    >
                      <option value={3000}>Teste 3000m</option>
                      <option value={5000}>Prova 5km</option>
                      <option value={10000}>Prova 10km</option>
                      <option value={15000}>Prova 15km</option>
                      <option value={21097}>Meia Maratona (21km)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Tempo (mm:ss)
                    </label>
                    <input
                      type="text"
                      value={vanTime}
                      onChange={(e) => setVanTime(e.target.value)}
                      placeholder="15:30"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Fator (% da VAN)
                    </label>
                    <input
                      type="number"
                      min={70}
                      max={105}
                      value={vanFactor}
                      onChange={(e) => setVanFactor(Number(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold"
                    />
                  </div>
                </div>

                <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex gap-6">
                    <div>
                      <p className="text-[11px] uppercase font-bold text-slate-400">
                        Velocidade no Teste
                      </p>
                      <p className="text-xl font-black">{testSpeedKmh.toFixed(2)} km/h</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase font-bold text-orange-400">
                        VAN Predita
                      </p>
                      <p className="text-2xl font-black text-orange-400">
                        {predictedVanKmh.toFixed(2)} km/h
                      </p>
                      <p className="text-xs text-slate-300">
                        Pace {kmhToPace(predictedVanKmh)}/km
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handleApplyVan}
                    className="px-5 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-black shadow-md"
                  >
                    Aplicar VAN ao Atleta
                  </button>
                </div>
              </div>
            )}

            {/* ABA 3: PRESCRIÇÃO & GRUPOS */}
            {coachTab === 'treinos' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddWorkout}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3"
                >
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Plus className="w-4 h-4 text-orange-500" /> Prescrever Novo Treino
                  </h3>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Título (ex.: 5x 1000m)"
                      value={workoutForm.titulo}
                      onChange={(e) => setWorkoutForm({ ...workoutForm, titulo: e.target.value })}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                    <select
                      value={workoutForm.dia}
                      onChange={(e) => setWorkoutForm({ ...workoutForm, dia: e.target.value })}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    >
                      {[
                        'Segunda-feira',
                        'Terça-feira',
                        'Quarta-feira',
                        'Quinta-feira',
                        'Sexta-feira',
                        'Sábado',
                        'Domingo'
                      ].map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <select
                      value={workoutForm.grupoAlvo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, grupoAlvo: e.target.value })
                      }
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold"
                    >
                      <option value="Todos">Para Todos os Grupos</option>
                      {GROUPS.map((g) => (
                        <option key={g} value={g}>
                          Apenas {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="number"
                      min={50}
                      max={120}
                      value={workoutForm.pctVan}
                      onChange={(e) => setWorkoutForm({ ...workoutForm, pctVan: e.target.value })}
                      placeholder="% da VAN"
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={100}
                      step={100}
                      value={workoutForm.tiroMetros}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, tiroMetros: e.target.value })
                      }
                      placeholder="Distância do tiro (m)"
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                    <select
                      value={workoutForm.tipo}
                      onChange={(e) => setWorkoutForm({ ...workoutForm, tipo: e.target.value })}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    >
                      <option value="Intervalado">Intervalado</option>
                      <option value="Fartlek">Fartlek</option>
                      <option value="Rodagem">Rodagem</option>
                      <option value="Longão">Longão</option>
                      <option value="Tempo Run">Tempo Run</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={workoutForm.descricao}
                    onChange={(e) =>
                      setWorkoutForm({ ...workoutForm, descricao: e.target.value })
                    }
                    placeholder="Detalhes do treino (aquecimento, pausas, desaquecimento)..."
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
                  >
                    Salvar Treino na Planilha
                  </button>
                </form>

                <div className="grid sm:grid-cols-2 gap-4">
                  {workouts.map((w) => (
                    <div
                      key={w.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3"
                    >
                      <div>
                        <span className="text-[11px] font-black uppercase text-orange-600">
                          {w.dia} • {w.grupoAlvo} • {w.pctVan}% VAN
                        </span>
                        <h4 className="text-sm font-black text-slate-900 mt-0.5">{w.titulo}</h4>
                        <p className="text-xs text-slate-500 mt-1">{w.descricao}</p>
                      </div>
                      <button
                        onClick={() => handleDeleteWorkout(w.id)}
                        className="p-2 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ABA 4: PROVAS & G10 */}
            {coachTab === 'provas' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddRace}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3"
                >
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Plus className="w-4 h-4 text-orange-500" /> Adicionar Prova / Etapa G10
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Nome da prova"
                      value={raceForm.nome}
                      onChange={(e) => setRaceForm({ ...raceForm, nome: e.target.value })}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                    <input
                      type="date"
                      required
                      value={raceForm.data}
                      onChange={(e) => setRaceForm({ ...raceForm, data: e.target.value })}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      placeholder="Cidade"
                      value={raceForm.cidade}
                      onChange={(e) => setRaceForm({ ...raceForm, cidade: e.target.value })}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Distâncias"
                      value={raceForm.distancias}
                      onChange={(e) => setRaceForm({ ...raceForm, distancias: e.target.value })}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                    <select
                      value={raceForm.categoria}
                      onChange={(e) => setRaceForm({ ...raceForm, categoria: e.target.value })}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    >
                      <option value="Etapa G10">Etapa G10</option>
                      <option value="Circuito Regional">Circuito Regional</option>
                      <option value="Longão/Desafio">Longão/Desafio</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
                  >
                    Adicionar ao Calendário
                  </button>
                </form>

                <div className="grid sm:grid-cols-2 gap-4">
                  {races.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3"
                    >
                      <div>
                        <span className="text-[11px] font-bold text-orange-600">
                          {r.categoria} • {r.data}
                        </span>
                        <h4 className="text-sm font-black text-slate-900 mt-0.5">{r.nome}</h4>
                        <p className="text-xs text-slate-500 mt-1">
                          {r.cidade} • {r.distancias}
                        </p>
                      </div>
                      <button
                        onClick={() => handleDeleteRace(r.id)}
                        className="p-2 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ABA 5: RELATÓRIOS & FREQUÊNCIA MENSAL */}
            {coachTab === 'relatorios' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-black text-slate-900">
                      Relatório Mensal de Frequência & Execução
                    </h3>
                    <p className="text-xs text-slate-500">
                      Acompanhe quem está concluindo os treinos prescritos e exporte para Excel ou Google Sheets.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="month"
                      value={reportMonth}
                      onChange={(e) => setReportMonth(e.target.value)}
                      className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
                    />
                    <button
                      onClick={handleExportMonthlyCSV}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm"
                    >
                      <Download className="w-4 h-4" />
                      Exportar CSV (Excel)
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-black uppercase text-slate-400">
                        <th className="px-4 py-2.5">Atleta</th>
                        <th className="px-4 py-2.5">Grupo</th>
                        <th className="px-4 py-2.5 text-center">Concluídos</th>
                        <th className="px-4 py-2.5">Frequência</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {approvedAthletes.map((a) => {
                        const available = workouts.filter(
                          (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === a.grupo
                        );
                        const doneCount = available.filter(
                          (w) => !!completedWorkouts[`${a.id}_${w.id}`]
                        ).length;
                        const pct =
                          available.length > 0
                            ? Math.round((doneCount / available.length) * 100)
                            : 0;
                        return (
                          <tr key={a.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-bold text-slate-900">{a.nome}</td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-xs font-bold border ${
                                  GROUP_STYLES[a.grupo] || GROUP_STYLES.Intermediário
                                }`}
                              >
                                {a.grupo}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-slate-700">
                              {doneCount} / {available.length}
                            </td>
                            <td className="px-4 py-3 min-w-[160px]">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      pct >= 75
                                        ? 'bg-emerald-500'
                                        : pct >= 40
                                        ? 'bg-amber-500'
                                        : 'bg-rose-500'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-xs font-black text-slate-700 w-9 text-right">
                                  {pct}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
