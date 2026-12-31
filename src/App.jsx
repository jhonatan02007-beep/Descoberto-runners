import React, { useEffect, useMemo, useState } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithCustomToken
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  setDoc
} from 'firebase/firestore';
import {
  Activity,
  Calendar,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';

// ============================================================
// CONFIGURAÇÃO DO FIREBASE (NUVEM EM TEMPO REAL)
// ============================================================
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
  typeof __firebase_config !== 'undefined'
    ? JSON.parse(__firebase_config)
    : defaultFirebaseConfig;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'descoberto-runners';

// Senha do professor lida via variável de ambiente na Vercel (VITE_COACH_PIN)
// Nunca deixar a senha hardcoded em texto puro no código-fonte.
const ENV_COACH_PIN = String(import.meta.env.VITE_COACH_PIN || '').trim();

const WEEK_DAY_ORDER = {
  'Segunda-feira': 1,
  'Terça-feira': 2,
  'Quarta-feira': 3,
  'Quinta-feira': 4,
  'Sexta-feira': 5,
  Sábado: 6,
  Domingo: 7
};

const ZONES = [
  { name: 'Z1 • Regenerativo', pct: 65, desc: 'Soltura leve e recuperação ativa' },
  { name: 'Z2 • Aeróbico Base', pct: 75, desc: 'Resistência, conversa confortável' },
  { name: 'Z3 • Ritmo / Tempo', pct: 85, desc: 'Esforço controlado, ritmo sustentado' },
  { name: 'Z4 • Limiar', pct: 92, desc: 'Ritmo forte de prova de 5km–10km' },
  { name: 'Z5 • VO2Máx / VAN', pct: 100, desc: 'Tiros curtos e intensos' }
];

// ============================================================
// UTILITÁRIOS DE RITMO / VAN / DATA LOCAL
// ============================================================
const formatPace = (speedKmh) => {
  if (!speedKmh || speedKmh <= 0) return '--:--';
  const totalSeconds = Math.round(3600 / speedKmh);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const parseTimeToSeconds = (timeStr) => {
  if (!timeStr) return 0;
  const parts = String(timeStr)
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return parts[0] * 60;
};

const getLocalDateKey = (date = new Date()) => {
  return date.toLocaleDateString('sv-SE'); // AAAA-MM-DD no horário local
};

const getWeekKey = (date = new Date()) => {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // volta para segunda-feira
  return d.toLocaleDateString('sv-SE'); // AAAA-MM-DD no horário local
};

const getCurrentMonthKey = () => {
  return getLocalDateKey().slice(0, 7);
};

const getWeeksInMonth = (monthKey) => {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return 4;
  const [year, month] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  return Math.max(4, Math.ceil(daysInMonth / 7));
};

export default function App() {
  // Nuvem / Autenticação
  const [user, setUser] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [loadingData, setLoadingData] = useState(true);

  // Dados principais (sem dados fictícios hardcoded)
  const [athletes, setAthletes] = useState([]);
  const [workouts, setWorkouts] = useState([]);
  const [races, setRaces] = useState([]);
  const [completedWorkouts, setCompletedWorkouts] = useState({});

  // Navegação e sessão (restaura aluno logado ao recarregar)
  const [view, setView] = useState(() => {
    try {
      const savedId = window.sessionStorage.getItem('dr_active_student_id');
      return savedId ? 'student' : 'home';
    } catch {
      return 'home';
    }
  });
  const [activeStudentId, setActiveStudentId] = useState(() => {
    try {
      return window.sessionStorage.getItem('dr_active_student_id') || null;
    } catch {
      return null;
    }
  });
  const [studentTab, setStudentTab] = useState('workouts'); // 'workouts' | 'zones' | 'calendar'
  const [coachTab, setCoachTab] = useState('athletes'); // 'athletes' | 'van' | 'workouts' | 'races' | 'reports'

  // Modais e mensagens
  const [toast, setToast] = useState(null);
  const [showCoachModal, setShowCoachModal] = useState(false);
  const [coachPinInput, setCoachPinInput] = useState('');
  const [coachPinError, setCoachPinError] = useState('');
  const [confirmModal, setConfirmModal] = useState(null); // { title, message, onConfirm }
  const [showPinModal, setShowPinModal] = useState(false);
  const [newPinForm, setNewPinForm] = useState({ current: '', next: '' });

  // Login e autocadastro de aluno
  const [homeMode, setHomeMode] = useState('login'); // 'login' | 'register'
  const [loginAthleteId, setLoginAthleteId] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [selfRegForm, setSelfRegForm] = useState({
    nome: '',
    whatsapp: '',
    pin: '',
    objetivo: '5km'
  });

  // Edição de aluno aprovado (Professor)
  const [editingAthlete, setEditingAthlete] = useState(null);

  // Avaliador de VAN
  const [vanAthleteId, setVanAthleteId] = useState('');
  const [testDistance, setTestDistance] = useState('3000');
  const [testTime, setTestTime] = useState('12:30');

  // Formulário de Treino (Criar / Editar)
  const [editingWorkoutId, setEditingWorkoutId] = useState(null);
  const [workoutForm, setWorkoutForm] = useState({
    dia: 'Terça-feira',
    titulo: '',
    grupoAlvo: 'Todos',
    tipo: 'Intervalado',
    pctVan: 95,
    tiroMetros: 1000,
    descricao: ''
  });

  // Formulário de Provas & G10 (Criar / Editar)
  const [editingRaceId, setEditingRaceId] = useState(null);
  const [raceForm, setRaceForm] = useState({
    nome: '',
    data: '',
    cidade: 'Descoberto / MG',
    distancias: '5km / 10km',
    categoria: 'Etapa G10'
  });

  // Relatório mensal
  const [reportMonth, setReportMonth] = useState(() => getCurrentMonthKey());
  const [resultado, setResultado] = useState(null);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  // ============================================================
  // AUTENTICAÇÃO E SINCRONIZAÇÃO EM TEMPO REAL (FIRESTORE)
  // ============================================================
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Erro na autenticação Firebase:', err);
      }
    };
    initAuth();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setCloudReady(!!currentUser);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    const basePath = ['artifacts', appId, 'public', 'data'];
    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 4) setLoadingData(false);
    };

    const unsubAthletes = onSnapshot(
      collection(db, ...basePath, 'athletes'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
        setAthletes(list);
        markLoaded();
      },
      (err) => {
        console.error('Erro ao ouvir atletas:', err);
        markLoaded();
      }
    );

    const unsubWorkouts = onSnapshot(
      collection(db, ...basePath, 'workouts'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (WEEK_DAY_ORDER[a.dia] || 99) - (WEEK_DAY_ORDER[b.dia] || 99));
        setWorkouts(list);
        markLoaded();
      },
      (err) => {
        console.error('Erro ao ouvir treinos:', err);
        markLoaded();
      }
    );

    const unsubRaces = onSnapshot(
      collection(db, ...basePath, 'races'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.data || '').localeCompare(b.data || ''));
        setRaces(list);
        markLoaded();
      },
      (err) => {
        console.error('Erro ao ouvir provas:', err);
        markLoaded();
      }
    );

    const unsubCompleted = onSnapshot(
      collection(db, ...basePath, 'completedWorkouts'),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data();
        });
        setCompletedWorkouts(map);
        markLoaded();
      },
      (err) => {
        console.error('Erro ao ouvir treinos concluídos:', err);
        markLoaded();
      }
    );

    return () => {
      unsubAthletes();
      unsubWorkouts();
      unsubRaces();
      unsubCompleted();
    };
  }, [user]);

  // ============================================================
  // DADOS DERIVADOS (MEMOS)
  // ============================================================
  const approvedAthletes = useMemo(
    () => athletes.filter((a) => a.status === 'aprovado'),
    [athletes]
  );

  const pendingAthletes = useMemo(
    () => athletes.filter((a) => a.status === 'pendente'),
    [athletes]
  );

  const activeStudent = useMemo(
    () => approvedAthletes.find((a) => a.id === activeStudentId) || null,
    [approvedAthletes, activeStudentId]
  );

  const selectedVanAthlete = useMemo(
    () => approvedAthletes.find((a) => a.id === vanAthleteId) || approvedAthletes[0] || null,
    [approvedAthletes, vanAthleteId]
  );

  const testSpeedKmh = useMemo(() => {
    const dist = Number(testDistance);
    const secs = parseTimeToSeconds(testTime);
    if (!dist || !secs) return 0;
    return Number(((dist / secs) * 3.6).toFixed(2));
  }, [testDistance, testTime]);

  const predictedVanKmh = useMemo(() => {
    if (!testSpeedKmh) return 0;
    const dist = Number(testDistance);
    const factor = dist <= 3000 ? 1.0 : dist <= 5000 ? 1.05 : dist <= 10000 ? 1.11 : 1.18;
    return Number((testSpeedKmh * factor).toFixed(1));
  }, [testSpeedKmh, testDistance]);

  const todayKey = useMemo(() => getLocalDateKey(), []);
  const currentWeekKey = useMemo(() => getWeekKey(), []);

  const upcomingRaces = useMemo(
    () => races.filter((r) => !r.data || r.data >= todayKey),
    [races, todayKey]
  );

  const pastRaces = useMemo(
    () => races.filter((r) => r.data && r.data < todayKey).reverse(),
    [races, todayKey]
  );

  // ============================================================
  // HANDLERS: AUTENTICAÇÃO PROFESSOR E ALUNO
  // ============================================================
  const handleOpenCoachArea = () => {
    setCoachPinInput('');
    setCoachPinError('');
    setShowCoachModal(true);
  };

  const handleCoachLogin = (e) => {
    e.preventDefault();
    if (!ENV_COACH_PIN) {
      setCoachPinError(
        'Configure a variável VITE_COACH_PIN na Vercel para habilitar o login seguro do professor.'
      );
      return;
    }
    if (coachPinInput === ENV_COACH_PIN) {
      setShowCoachModal(false);
      setView('coach');
      showToast('Bem-vindo à Área do Professor!');
    } else {
      setCoachPinError('Senha incorreta. Tente novamente.');
    }
  };

  const handleSelfRegister = async (e) => {
    e.preventDefault();
    if (!selfRegForm.nome.trim() || !/^\d{4}$/.test(selfRegForm.pin)) {
      showToast('Preencha seu nome e uma senha numérica de 4 dígitos.');
      return;
    }
    if (!user) {
      showToast('Aguarde a conexão com a nuvem para enviar seu cadastro.');
      return;
    }
    const newAthlete = {
      id: `a_${Date.now()}`,
      nome: selfRegForm.nome.trim(),
      whatsapp: selfRegForm.whatsapp.trim(),
      pin: selfRegForm.pin,
      objetivo: selfRegForm.objetivo,
      grupo: 'Iniciante',
      vanKmh: 10.0,
      vanHistory: [],
      status: 'pendente',
      ultimaAvaliacao: getLocalDateKey()
    };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', newAthlete.id),
        newAthlete
      );
      setSelfRegForm({ nome: '', whatsapp: '', pin: '', objetivo: '5km' });
      setHomeMode('login');
      showToast('Cadastro enviado para aprovação do professor!');
    } catch (err) {
      console.error('Erro ao salvar autocadastro na nuvem:', err);
      showToast('Erro ao salvar na nuvem. Tente novamente.');
    }
  };

  const handleStudentLogin = (e) => {
    e.preventDefault();
    const athlete = approvedAthletes.find((a) => a.id === loginAthleteId);
    if (!athlete) {
      showToast('Selecione seu nome na lista.');
      return;
    }
    if (athlete.pin && athlete.pin !== loginPin) {
      showToast('Senha de 4 dígitos incorreta.');
      return;
    }
    try {
      window.sessionStorage.setItem('dr_active_student_id', athlete.id);
    } catch {}
    setActiveStudentId(athlete.id);
    setLoginPin('');
    setStudentTab('workouts');
    setView('student');
    showToast(`Bons treinos, ${athlete.nome.split(' ')[0]}!`);
  };

  const handleChangeOwnPin = async (e) => {
    e.preventDefault();
    if (!activeStudent || !user) return;
    if (activeStudent.pin && newPinForm.current !== activeStudent.pin) {
      showToast('PIN atual incorreto.');
      return;
    }
    if (!/^\d{4}$/.test(newPinForm.next)) {
      showToast('O novo PIN deve ter exatamente 4 números.');
      return;
    }
    const updated = { ...activeStudent, pin: newPinForm.next };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', activeStudent.id),
        updated
      );
      setNewPinForm({ current: '', next: '' });
      setShowPinModal(false);
      showToast('PIN atualizado com sucesso!');
    } catch (err) {
      console.error('Erro ao trocar PIN:', err);
      showToast('Erro ao salvar novo PIN.');
    }
  };

  // ============================================================
  // HANDLERS: ALUNOS & VAN (PROFESSOR)
  // ============================================================
  const handleApproveAthlete = async (athleteId, grupo) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target || !user) return;
    const updated = { ...target, status: 'aprovado', grupo };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
        updated
      );
      showToast(`${target.nome} aprovado no grupo ${grupo}!`);
    } catch (err) {
      console.error('Erro ao aprovar aluno:', err);
      showToast('Erro ao aprovar aluno na nuvem.');
    }
  };

  const handleRejectAthlete = async (athleteId) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId));
      showToast('Cadastro removido.');
    } catch (err) {
      console.error('Erro ao recusar aluno:', err);
      showToast('Erro ao remover cadastro.');
    }
  };

  const handleSaveEditedAthlete = async (e) => {
    e.preventDefault();
    if (!editingAthlete || !user) return;
    if (!editingAthlete.nome.trim()) {
      showToast('O nome do aluno não pode ficar vazio.');
      return;
    }
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', editingAthlete.id),
        {
          ...editingAthlete,
          nome: editingAthlete.nome.trim(),
          vanKmh: Number(editingAthlete.vanKmh) || 10.0
        }
      );
      setEditingAthlete(null);
      showToast('Dados do aluno atualizados!');
    } catch (err) {
      console.error('Erro ao editar aluno:', err);
      showToast('Erro ao salvar alterações do aluno.');
    }
  };

  const handleChangeGroup = async (athleteId, novoGrupo) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target || !user) return;
    const updated = { ...target, grupo: novoGrupo };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
        updated
      );
      showToast(`Grupo alterado para ${novoGrupo}.`);
    } catch (err) {
      console.error('Erro ao alterar grupo:', err);
      showToast('Erro ao alterar grupo.');
    }
  };

  const handleResetStudentPin = async (athleteId) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target || !user) return;
    const updated = { ...target, pin: '0000' };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
        updated
      );
      showToast(`PIN de ${target.nome} resetado para 0000.`);
    } catch (err) {
      console.error('Erro ao resetar PIN:', err);
      showToast('Erro ao resetar PIN.');
    }
  };

  const handleSelectVanAthlete = (id) => {
    setVanAthleteId(id);
  };

  const handleApplyVan = async () => {
    if (!selectedVanAthlete || !predictedVanKmh || !user) return;
    const today = getLocalDateKey();
    const prevHistory = Array.isArray(selectedVanAthlete.vanHistory)
      ? selectedVanAthlete.vanHistory
      : [];
    const newEntry = {
      data: today,
      vanKmh: predictedVanKmh,
      distancia: Number(testDistance),
      tempo: testTime
    };
    const updated = {
      ...selectedVanAthlete,
      vanKmh: predictedVanKmh,
      ultimaAvaliacao: today,
      vanHistory: [newEntry, ...prevHistory].slice(0, 20)
    };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', selectedVanAthlete.id),
        updated
      );
      showToast(`VAN de ${selectedVanAthlete.nome} atualizada para ${predictedVanKmh} km/h!`);
    } catch (err) {
      console.error('Erro ao atualizar VAN na nuvem:', err);
      showToast('Erro ao atualizar VAN na nuvem.');
    }
  };

  // ============================================================
  // HANDLERS: TREINOS (CRIAR, EDITAR, EXCLUIR)
  // ============================================================
  const handleAddWorkout = async (e) => {
    e.preventDefault();
    if (!workoutForm.titulo.trim() || !user) return;
    const isEditing = !!editingWorkoutId;
    const targetId = editingWorkoutId || `w_${Date.now()}`;
    const payload = {
      id: targetId,
      ...workoutForm,
      titulo: workoutForm.titulo.trim(),
      repeticoes: Number(workoutForm.repeticoes) || null,
      pctFraco: Number(workoutForm.pctFraco) || null,
      pctVan: Number(workoutForm.pctVan) || 80,
      tiroMetros: Number(workoutForm.tiroMetros) || 1000
    };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'workouts', targetId),
        payload
      );
      setEditingWorkoutId(null);
      setWorkoutForm({
        dia: 'Terça-feira',
        titulo: '',
        grupoAlvo: 'Todos',
        tipo: 'Intervalado',
        pctVan: 95,
        tiroMetros: 1000,
        descricao: ''
      });
      showToast(isEditing ? 'Treino atualizado na nuvem!' : 'Treino prescrito e salvo na nuvem!');
    } catch (err) {
      console.error('Erro ao salvar treino na nuvem:', err);
      showToast('Erro ao salvar treino na nuvem.');
    }
  };

  const handleEditWorkout = (w) => {
    setEditingWorkoutId(w.id);
    setWorkoutForm({
      dia: w.dia || 'Terça-feira',
      titulo: w.titulo || '',
      grupoAlvo: w.grupoAlvo || 'Todos',
      tipo: w.tipo || 'Intervalado',
      pctVan: w.pctVan ?? 95,
      tiroMetros: w.tiroMetros ?? 1000,
      repeticoes: w.repeticoes || '',
      pctFraco: w.pctFraco || '',
      descricao: w.descricao || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteWorkout = async (id) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'workouts', id));
      if (editingWorkoutId === id) {
        setEditingWorkoutId(null);
        setWorkoutForm({
          dia: 'Terça-feira',
          titulo: '',
          grupoAlvo: 'Todos',
          tipo: 'Intervalado',
          pctVan: 95,
          tiroMetros: 1000,
          descricao: ''
        });
      }
      showToast('Treino removido.');
    } catch (err) {
      console.error('Erro ao remover treino na nuvem:', err);
      showToast('Erro ao remover treino.');
    }
  };

  // ============================================================
  // HANDLERS: PROVAS & G10 (CRIAR, EDITAR, EXCLUIR)
  // ============================================================
  const handleAddRace = async (e) => {
    e.preventDefault();
    if (!raceForm.nome.trim() || !raceForm.data || !user) return;
    const isEditing = !!editingRaceId;
    const targetId = editingRaceId || `r_${Date.now()}`;
    const payload = {
      id: targetId,
      ...raceForm,
      nome: raceForm.nome.trim()
    };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'races', targetId),
        payload
      );
      setEditingRaceId(null);
      setRaceForm({
        nome: '',
        data: '',
        cidade: 'Descoberto / MG',
        distancias: '5km / 10km',
        categoria: 'Etapa G10'
      });
      showToast(isEditing ? 'Prova atualizada na nuvem!' : 'Prova adicionada e salva na nuvem!');
    } catch (err) {
      console.error('Erro ao salvar prova na nuvem:', err);
      showToast('Erro ao salvar prova na nuvem.');
    }
  };

  const handleEditRace = (r) => {
    setEditingRaceId(r.id);
    setRaceForm({
      nome: r.nome || '',
      data: r.data || '',
      cidade: r.cidade || 'Descoberto / MG',
      distancias: r.distancias || '5km / 10km',
      categoria: r.categoria || 'Etapa G10'
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteRace = async (id) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'races', id));
      if (editingRaceId === id) {
        setEditingRaceId(null);
        setRaceForm({
          nome: '',
          data: '',
          cidade: 'Descoberto / MG',
          distancias: '5km / 10km',
          categoria: 'Etapa G10'
        });
      }
      showToast('Prova removida do calendário.');
    } catch (err) {
      console.error('Erro ao remover prova na nuvem:', err);
      showToast('Erro ao remover prova.');
    }
  };

  // ============================================================
  // HANDLER: CONCLUIR TREINO DA SEMANA (ALUNO)
  // ============================================================
  const toggleWorkoutDone = async (workoutId, extra = {}) => {
    if (!activeStudent || !user) return;
    const weekKey = getWeekKey();
    const key = `${activeStudent.id}_${workoutId}_${weekKey}`;
    const alreadyDone = !!completedWorkouts[key];
    if (alreadyDone) {
      try {
        await deleteDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'completedWorkouts', key)
        );
        showToast('Treino da semana desmarcado.');
      } catch (err) {
        console.error('Erro ao desmarcar treino:', err);
        showToast('Erro ao desmarcar treino.');
      }
    } else {
      const record = {
        athleteId: activeStudent.id,
        workoutId,
        weekKey,
        month: getCurrentMonthKey(),
        completedAt: getLocalDateKey(),
        ...extra
      };
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'completedWorkouts', key),
          record
        );
        showToast('Treino da semana concluído e salvo na nuvem!');
        return true;
      } catch (err) {
        console.error('Erro ao salvar conclusão:', err);
        showToast('Erro ao salvar conclusão na nuvem.');
      }
    }
  };

  const salvarResultado = async (e) => {
    e.preventDefault();
    const km = Number(resultado.km.replace(',', '.'));
    const segundos = parseTimeToSeconds(resultado.tempo);
    if (!(km > 0) || !segundos) {
      showToast('Confira a distância e o tempo.');
      return;
    }
    const ok = await toggleWorkoutDone(resultado.workoutId, {
      km,
      tempo: resultado.tempo.trim()
    });
    if (ok) setResultado(null);
  };

  // ============================================================
  // RELATÓRIO MENSAL & EXPORTAÇÃO CSV (SEMANAS DO MÊS)
  // ============================================================
  const weeksInReportMonth = useMemo(() => getWeeksInMonth(reportMonth), [reportMonth]);

  const reportRows = useMemo(() => {
    return approvedAthletes.map((a) => {
      const weeklyWorkouts = workouts.filter(
        (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === a.grupo
      ).length;
      const available = weeklyWorkouts * weeksInReportMonth;
      const done = Object.values(completedWorkouts).filter(
        (c) => c.athleteId === a.id && c.month === reportMonth
      ).length;
      const pct = available > 0 ? Math.min(100, Math.round((done / available) * 100)) : 0;
      return { athlete: a, available, done, pct };
    });
  }, [approvedAthletes, workouts, completedWorkouts, reportMonth, weeksInReportMonth]);

  const handleExportCsv = () => {
    const header = [
      'Aluno',
      'Grupo',
      'VAN (km/h)',
      'Mês',
      'Semanas',
      'Concluídos',
      'Disponíveis',
      'Adesão (%)'
    ].join(';');
    const lines = reportRows.map((r) =>
      [
        r.athlete.nome,
        r.athlete.grupo,
        r.athlete.vanKmh,
        reportMonth,
        weeksInReportMonth,
        r.done,
        r.available,
        `${r.pct}%`
      ].join(';')
    );
    const csv = '\uFEFF' + [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `frequencia-descoberto-runners-${reportMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Relatório CSV exportado!');
  };

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* HEADER */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-tight leading-none">
                Descoberto Runners
              </h1>
              <p className="text-[11px] text-slate-400">Assessoria de Corrida</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                cloudReady
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
            >
              <Cloud className="w-3 h-3" />
              {cloudReady ? 'Nuvem ativa' : 'Conectando...'}
            </span>
            {view === 'home' ? (
              <button
                onClick={handleOpenCoachArea}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold border border-slate-700 transition"
              >
                <Lock className="w-3.5 h-3.5 text-orange-400" />
                Professor
              </button>
            ) : (
              <button
                onClick={() => {
                  try {
                    window.sessionStorage.removeItem('dr_active_student_id');
                  } catch {}
                  setView('home');
                  setActiveStudentId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold border border-slate-700"
              >
                <LogOut className="w-3.5 h-3.5 text-orange-400" />
                Sair
              </button>
            )}
          </div>
        </div>
      </header>

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl border border-slate-700 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* MODAL SENHA DO PROFESSOR */}
      {showCoachModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-orange-500" /> Acesso do Professor
              </h3>
              <button
                onClick={() => setShowCoachModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCoachLogin} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Senha do Professor
                </label>
                <input
                  type="password"
                  autoFocus
                  value={coachPinInput}
                  onChange={(e) => setCoachPinInput(e.target.value)}
                  placeholder="Digite sua senha"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                {coachPinError && (
                  <p className="text-xs font-bold text-rose-600 mt-1.5">{coachPinError}</p>
                )}
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black"
              >
                Entrar no Painel
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-import React, { useEffect, useMemo, useState } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithCustomToken
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  setDoc
} from 'firebase/firestore';
import {
  Activity,
  Calendar,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';

// ============================================================
// CONFIGURAÇÃO DO FIREBASE (NUVEM EM TEMPO REAL)
// ============================================================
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
  typeof __firebase_config !== 'undefined'
    ? JSON.parse(__firebase_config)
    : defaultFirebaseConfig;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'descoberto-runners';

// Senha do professor lida via variável de ambiente na Vercel (VITE_COACH_PIN)
// Nunca deixar a senha hardcoded em texto puro no código-fonte.
const ENV_COACH_PIN = String(import.meta.env.VITE_COACH_PIN || '').trim();

const WEEK_DAY_ORDER = {
  'Segunda-feira': 1,
  'Terça-feira': 2,
  'Quarta-feira': 3,
  'Quinta-feira': 4,
  'Sexta-feira': 5,
  Sábado: 6,
  Domingo: 7
};

const ZONES = [
  { name: 'Z1 • Regenerativo', pct: 65, desc: 'Soltura leve e recuperação ativa' },
  { name: 'Z2 • Aeróbico Base', pct: 75, desc: 'Resistência, conversa confortável' },
  { name: 'Z3 • Ritmo / Tempo', pct: 85, desc: 'Esforço controlado, ritmo sustentado' },
  { name: 'Z4 • Limiar', pct: 92, desc: 'Ritmo forte de prova de 5km–10km' },
  { name: 'Z5 • VO2Máx / VAN', pct: 100, desc: 'Tiros curtos e intensos' }
];

// ============================================================
// UTILITÁRIOS DE RITMO / VAN / DATA LOCAL
// ============================================================
const formatPace = (speedKmh) => {
  if (!speedKmh || speedKmh <= 0) return '--:--';
  const totalSeconds = Math.round(3600 / speedKmh);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const parseTimeToSeconds = (timeStr) => {
  if (!timeStr) return 0;
  const parts = String(timeStr)
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return parts[0] * 60;
};

const getLocalDateKey = (date = new Date()) => {
  return date.toLocaleDateString('sv-SE'); // AAAA-MM-DD no horário local
};

const getWeekKey = (date = new Date()) => {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // volta para segunda-feira
  return d.toLocaleDateString('sv-SE'); // AAAA-MM-DD no horário local
};

const getCurrentMonthKey = () => {
  return getLocalDateKey().slice(0, 7);
};

const getWeeksInMonth = (monthKey) => {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return 4;
  const [year, month] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  return Math.max(4, Math.ceil(daysInMonth / 7));
};

export default function App() {
  // Nuvem / Autenticação
  const [user, setUser] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [loadingData, setLoadingData] = useState(true);

  // Dados principais (sem dados fictícios hardcoded)
  const [athletes, setAthletes] = useState([]);
  const [workouts, setWorkouts] = useState([]);
  const [races, setRaces] = useState([]);
  const [completedWorkouts, setCompletedWorkouts] = useState({});

  // Navegação e sessão (restaura aluno logado ao recarregar)
  const [view, setView] = useState(() => {
    try {
      const savedId = window.sessionStorage.getItem('dr_active_student_id');
      return savedId ? 'student' : 'home';
    } catch {
      return 'home';
    }
  });
  const [activeStudentId, setActiveStudentId] = useState(() => {
    try {
      return window.sessionStorage.getItem('dr_active_student_id') || null;
    } catch {
      return null;
    }
  });
  const [studentTab, setStudentTab] = useState('workouts'); // 'workouts' | 'zones' | 'calendar'
  const [coachTab, setCoachTab] = useState('athletes'); // 'athletes' | 'van' | 'workouts' | 'races' | 'reports'

  // Modais e mensagens
  const [toast, setToast] = useState(null);
  const [showCoachModal, setShowCoachModal] = useState(false);
  const [coachPinInput, setCoachPinInput] = useState('');
  const [coachPinError, setCoachPinError] = useState('');
  const [confirmModal, setConfirmModal] = useState(null); // { title, message, onConfirm }
  const [showPinModal, setShowPinModal] = useState(false);
  const [newPinForm, setNewPinForm] = useState({ current: '', next: '' });

  // Login e autocadastro de aluno
  const [homeMode, setHomeMode] = useState('login'); // 'login' | 'register'
  const [loginAthleteId, setLoginAthleteId] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [selfRegForm, setSelfRegForm] = useState({
    nome: '',
    whatsapp: '',
    pin: '',
    objetivo: '5km'
  });

  // Edição de aluno aprovado (Professor)
  const [editingAthlete, setEditingAthlete] = useState(null);

  // Avaliador de VAN
  const [vanAthleteId, setVanAthleteId] = useState('');
  const [testDistance, setTestDistance] = useState('3000');
  const [testTime, setTestTime] = useState('12:30');

  // Formulário de Treino (Criar / Editar)
  const [editingWorkoutId, setEditingWorkoutId] = useState(null);
  const [workoutForm, setWorkoutForm] = useState({
    dia: 'Terça-feira',
    titulo: '',
    grupoAlvo: 'Todos',
    tipo: 'Intervalado',
    pctVan: 95,
    tiroMetros: 1000,
    descricao: ''
  });

  // Formulário de Provas & G10 (Criar / Editar)
  const [editingRaceId, setEditingRaceId] = useState(null);
  const [raceForm, setRaceForm] = useState({
    nome: '',
    data: '',
    cidade: 'Descoberto / MG',
    distancias: '5km / 10km',
    categoria: 'Etapa G10'
  });

  // Relatório mensal
  const [reportMonth, setReportMonth] = useState(() => getCurrentMonthKey());
  const [resultado, setResultado] = useState(null);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  // ============================================================
  // AUTENTICAÇÃO E SINCRONIZAÇÃO EM TEMPO REAL (FIRESTORE)
  // ============================================================
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Erro na autenticação Firebase:', err);
      }
    };
    initAuth();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setCloudReady(!!currentUser);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    const basePath = ['artifacts', appId, 'public', 'data'];
    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 4) setLoadingData(false);
    };

    const unsubAthletes = onSnapshot(
      collection(db, ...basePath, 'athletes'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
        setAthletes(list);
        markLoaded();
      },
      (err) => {
        console.error('Erro ao ouvir atletas:', err);
        markLoaded();
      }
    );

    const unsubWorkouts = onSnapshot(
      collection(db, ...basePath, 'workouts'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (WEEK_DAY_ORDER[a.dia] || 99) - (WEEK_DAY_ORDER[b.dia] || 99));
        setWorkouts(list);
        markLoaded();
      },
      (err) => {
        console.error('Erro ao ouvir treinos:', err);
        markLoaded();
      }
    );

    const unsubRaces = onSnapshot(
      collection(db, ...basePath, 'races'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.data || '').localeCompare(b.data || ''));
        setRaces(list);
        markLoaded();
      },
      (err) => {
        console.error('Erro ao ouvir provas:', err);
        markLoaded();
      }
    );

    const unsubCompleted = onSnapshot(
      collection(db, ...basePath, 'completedWorkouts'),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data();
        });
        setCompletedWorkouts(map);
        markLoaded();
      },
      (err) => {
        console.error('Erro ao ouvir treinos concluídos:', err);
        markLoaded();
      }
    );

    return () => {
      unsubAthletes();
      unsubWorkouts();
      unsubRaces();
      unsubCompleted();
    };
  }, [user]);

  // ============================================================
  // DADOS DERIVADOS (MEMOS)
  // ============================================================
  const approvedAthletes = useMemo(
    () => athletes.filter((a) => a.status === 'aprovado'),
    [athletes]
  );

  const pendingAthletes = useMemo(
    () => athletes.filter((a) => a.status === 'pendente'),
    [athletes]
  );

  const activeStudent = useMemo(
    () => approvedAthletes.find((a) => a.id === activeStudentId) || null,
    [approvedAthletes, activeStudentId]
  );

  const selectedVanAthlete = useMemo(
    () => approvedAthletes.find((a) => a.id === vanAthleteId) || approvedAthletes[0] || null,
    [approvedAthletes, vanAthleteId]
  );

  const testSpeedKmh = useMemo(() => {
    const dist = Number(testDistance);
    const secs = parseTimeToSeconds(testTime);
    if (!dist || !secs) return 0;
    return Number(((dist / secs) * 3.6).toFixed(2));
  }, [testDistance, testTime]);

  const predictedVanKmh = useMemo(() => {
    if (!testSpeedKmh) return 0;
    const dist = Number(testDistance);
    const factor = dist <= 3000 ? 1.0 : dist <= 5000 ? 1.05 : dist <= 10000 ? 1.11 : 1.18;
    return Number((testSpeedKmh * factor).toFixed(1));
  }, [testSpeedKmh, testDistance]);

  const todayKey = useMemo(() => getLocalDateKey(), []);
  const currentWeekKey = useMemo(() => getWeekKey(), []);

  const upcomingRaces = useMemo(
    () => races.filter((r) => !r.data || r.data >= todayKey),
    [races, todayKey]
  );

  const pastRaces = useMemo(
    () => races.filter((r) => r.data && r.data < todayKey).reverse(),
    [races, todayKey]
  );

  // ============================================================
  // HANDLERS: AUTENTICAÇÃO PROFESSOR E ALUNO
  // ============================================================
  const handleOpenCoachArea = () => {
    setCoachPinInput('');
    setCoachPinError('');
    setShowCoachModal(true);
  };

  const handleCoachLogin = (e) => {
    e.preventDefault();
    if (!ENV_COACH_PIN) {
      setCoachPinError(
        'Configure a variável VITE_COACH_PIN na Vercel para habilitar o login seguro do professor.'
      );
      return;
    }
    if (coachPinInput === ENV_COACH_PIN) {
      setShowCoachModal(false);
      setView('coach');
      showToast('Bem-vindo à Área do Professor!');
    } else {
      setCoachPinError('Senha incorreta. Tente novamente.');
    }
  };

  const handleSelfRegister = async (e) => {
    e.preventDefault();
    if (!selfRegForm.nome.trim() || !/^\d{4}$/.test(selfRegForm.pin)) {
      showToast('Preencha seu nome e uma senha numérica de 4 dígitos.');
      return;
    }
    if (!user) {
      showToast('Aguarde a conexão com a nuvem para enviar seu cadastro.');
      return;
    }
    const newAthlete = {
      id: `a_${Date.now()}`,
      nome: selfRegForm.nome.trim(),
      whatsapp: selfRegForm.whatsapp.trim(),
      pin: selfRegForm.pin,
      objetivo: selfRegForm.objetivo,
      grupo: 'Iniciante',
      vanKmh: 10.0,
      vanHistory: [],
      status: 'pendente',
      ultimaAvaliacao: getLocalDateKey()
    };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', newAthlete.id),
        newAthlete
      );
      setSelfRegForm({ nome: '', whatsapp: '', pin: '', objetivo: '5km' });
      setHomeMode('login');
      showToast('Cadastro enviado para aprovação do professor!');
    } catch (err) {
      console.error('Erro ao salvar autocadastro na nuvem:', err);
      showToast('Erro ao salvar na nuvem. Tente novamente.');
    }
  };

  const handleStudentLogin = (e) => {
    e.preventDefault();
    const athlete = approvedAthletes.find((a) => a.id === loginAthleteId);
    if (!athlete) {
      showToast('Selecione seu nome na lista.');
      return;
    }
    if (athlete.pin && athlete.pin !== loginPin) {
      showToast('Senha de 4 dígitos incorreta.');
      return;
    }
    try {
      window.sessionStorage.setItem('dr_active_student_id', athlete.id);
    } catch {}
    setActiveStudentId(athlete.id);
    setLoginPin('');
    setStudentTab('workouts');
    setView('student');
    showToast(`Bons treinos, ${athlete.nome.split(' ')[0]}!`);
  };

  const handleChangeOwnPin = async (e) => {
    e.preventDefault();
    if (!activeStudent || !user) return;
    if (activeStudent.pin && newPinForm.current !== activeStudent.pin) {
      showToast('PIN atual incorreto.');
      return;
    }
    if (!/^\d{4}$/.test(newPinForm.next)) {
      showToast('O novo PIN deve ter exatamente 4 números.');
      return;
    }
    const updated = { ...activeStudent, pin: newPinForm.next };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', activeStudent.id),
        updated
      );
      setNewPinForm({ current: '', next: '' });
      setShowPinModal(false);
      showToast('PIN atualizado com sucesso!');
    } catch (err) {
      console.error('Erro ao trocar PIN:', err);
      showToast('Erro ao salvar novo PIN.');
    }
  };

  // ============================================================
  // HANDLERS: ALUNOS & VAN (PROFESSOR)
  // ============================================================
  const handleApproveAthlete = async (athleteId, grupo) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target || !user) return;
    const updated = { ...target, status: 'aprovado', grupo };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
        updated
      );
      showToast(`${target.nome} aprovado no grupo ${grupo}!`);
    } catch (err) {
      console.error('Erro ao aprovar aluno:', err);
      showToast('Erro ao aprovar aluno na nuvem.');
    }
  };

  const handleRejectAthlete = async (athleteId) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId));
      showToast('Cadastro removido.');
    } catch (err) {
      console.error('Erro ao recusar aluno:', err);
      showToast('Erro ao remover cadastro.');
    }
  };

  const handleSaveEditedAthlete = async (e) => {
    e.preventDefault();
    if (!editingAthlete || !user) return;
    if (!editingAthlete.nome.trim()) {
      showToast('O nome do aluno não pode ficar vazio.');
      return;
    }
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', editingAthlete.id),
        {
          ...editingAthlete,
          nome: editingAthlete.nome.trim(),
          vanKmh: Number(editingAthlete.vanKmh) || 10.0
        }
      );
      setEditingAthlete(null);
      showToast('Dados do aluno atualizados!');
    } catch (err) {
      console.error('Erro ao editar aluno:', err);
      showToast('Erro ao salvar alterações do aluno.');
    }
  };

  const handleChangeGroup = async (athleteId, novoGrupo) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target || !user) return;
    const updated = { ...target, grupo: novoGrupo };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
        updated
      );
      showToast(`Grupo alterado para ${novoGrupo}.`);
    } catch (err) {
      console.error('Erro ao alterar grupo:', err);
      showToast('Erro ao alterar grupo.');
    }
  };

  const handleResetStudentPin = async (athleteId) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target || !user) return;
    const updated = { ...target, pin: '0000' };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
        updated
      );
      showToast(`PIN de ${target.nome} resetado para 0000.`);
    } catch (err) {
      console.error('Erro ao resetar PIN:', err);
      showToast('Erro ao resetar PIN.');
    }
  };

  const handleSelectVanAthlete = (id) => {
    setVanAthleteId(id);
  };

  const handleApplyVan = async () => {
    if (!selectedVanAthlete || !predictedVanKmh || !user) return;
    const today = getLocalDateKey();
    const prevHistory = Array.isArray(selectedVanAthlete.vanHistory)
      ? selectedVanAthlete.vanHistory
      : [];
    const newEntry = {
      data: today,
      vanKmh: predictedVanKmh,
      distancia: Number(testDistance),
      tempo: testTime
    };
    const updated = {
      ...selectedVanAthlete,
      vanKmh: predictedVanKmh,
      ultimaAvaliacao: today,
      vanHistory: [newEntry, ...prevHistory].slice(0, 20)
    };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'athletes', selectedVanAthlete.id),
        updated
      );
      showToast(`VAN de ${selectedVanAthlete.nome} atualizada para ${predictedVanKmh} km/h!`);
    } catch (err) {
      console.error('Erro ao atualizar VAN na nuvem:', err);
      showToast('Erro ao atualizar VAN na nuvem.');
    }
  };

  // ============================================================
  // HANDLERS: TREINOS (CRIAR, EDITAR, EXCLUIR)
  // ============================================================
  const handleAddWorkout = async (e) => {
    e.preventDefault();
    if (!workoutForm.titulo.trim() || !user) return;
    const isEditing = !!editingWorkoutId;
    const targetId = editingWorkoutId || `w_${Date.now()}`;
    const payload = {
      id: targetId,
      ...workoutForm,
      titulo: workoutForm.titulo.trim(),
      repeticoes: Number(workoutForm.repeticoes) || null,
      pctFraco: Number(workoutForm.pctFraco) || null,
      pctVan: Number(workoutForm.pctVan) || 80,
      tiroMetros: Number(workoutForm.tiroMetros) || 1000
    };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'workouts', targetId),
        payload
      );
      setEditingWorkoutId(null);
      setWorkoutForm({
        dia: 'Terça-feira',
        titulo: '',
        grupoAlvo: 'Todos',
        tipo: 'Intervalado',
        pctVan: 95,
        tiroMetros: 1000,
        descricao: ''
      });
      showToast(isEditing ? 'Treino atualizado na nuvem!' : 'Treino prescrito e salvo na nuvem!');
    } catch (err) {
      console.error('Erro ao salvar treino na nuvem:', err);
      showToast('Erro ao salvar treino na nuvem.');
    }
  };

  const handleEditWorkout = (w) => {
    setEditingWorkoutId(w.id);
    setWorkoutForm({
      dia: w.dia || 'Terça-feira',
      titulo: w.titulo || '',
      grupoAlvo: w.grupoAlvo || 'Todos',
      tipo: w.tipo || 'Intervalado',
      pctVan: w.pctVan ?? 95,
      tiroMetros: w.tiroMetros ?? 1000,
      repeticoes: w.repeticoes || '',
      pctFraco: w.pctFraco || '',
      descricao: w.descricao || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteWorkout = async (id) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'workouts', id));
      if (editingWorkoutId === id) {
        setEditingWorkoutId(null);
        setWorkoutForm({
          dia: 'Terça-feira',
          titulo: '',
          grupoAlvo: 'Todos',
          tipo: 'Intervalado',
          pctVan: 95,
          tiroMetros: 1000,
          descricao: ''
        });
      }
      showToast('Treino removido.');
    } catch (err) {
      console.error('Erro ao remover treino na nuvem:', err);
      showToast('Erro ao remover treino.');
    }
  };

  // ============================================================
  // HANDLERS: PROVAS & G10 (CRIAR, EDITAR, EXCLUIR)
  // ============================================================
  const handleAddRace = async (e) => {
    e.preventDefault();
    if (!raceForm.nome.trim() || !raceForm.data || !user) return;
    const isEditing = !!editingRaceId;
    const targetId = editingRaceId || `r_${Date.now()}`;
    const payload = {
      id: targetId,
      ...raceForm,
      nome: raceForm.nome.trim()
    };
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'races', targetId),
        payload
      );
      setEditingRaceId(null);
      setRaceForm({
        nome: '',
        data: '',
        cidade: 'Descoberto / MG',
        distancias: '5km / 10km',
        categoria: 'Etapa G10'
      });
      showToast(isEditing ? 'Prova atualizada na nuvem!' : 'Prova adicionada e salva na nuvem!');
    } catch (err) {
      console.error('Erro ao salvar prova na nuvem:', err);
      showToast('Erro ao salvar prova na nuvem.');
    }
  };

  const handleEditRace = (r) => {
    setEditingRaceId(r.id);
    setRaceForm({
      nome: r.nome || '',
      data: r.data || '',
      cidade: r.cidade || 'Descoberto / MG',
      distancias: r.distancias || '5km / 10km',
      categoria: r.categoria || 'Etapa G10'
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteRace = async (id) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'races', id));
      if (editingRaceId === id) {
        setEditingRaceId(null);
        setRaceForm({
          nome: '',
          data: '',
          cidade: 'Descoberto / MG',
          distancias: '5km / 10km',
          categoria: 'Etapa G10'
        });
      }
      showToast('Prova removida do calendário.');
    } catch (err) {
      console.error('Erro ao remover prova na nuvem:', err);
      showToast('Erro ao remover prova.');
    }
  };

  // ============================================================
  // HANDLER: CONCLUIR TREINO DA SEMANA (ALUNO)
  // ============================================================
  const toggleWorkoutDone = async (workoutId, extra = {}) => {
    if (!activeStudent || !user) return;
    const weekKey = getWeekKey();
    const key = `${activeStudent.id}_${workoutId}_${weekKey}`;
    const alreadyDone = !!completedWorkouts[key];
    if (alreadyDone) {
      try {
        await deleteDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'completedWorkouts', key)
        );
        showToast('Treino da semana desmarcado.');
      } catch (err) {
        console.error('Erro ao desmarcar treino:', err);
        showToast('Erro ao desmarcar treino.');
      }
    } else {
      const record = {
        athleteId: activeStudent.id,
        workoutId,
        weekKey,
        month: getCurrentMonthKey(),
        completedAt: getLocalDateKey(),
        ...extra
      };
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'completedWorkouts', key),
          record
        );
        showToast('Treino da semana concluído e salvo na nuvem!');
        return true;
      } catch (err) {
        console.error('Erro ao salvar conclusão:', err);
        showToast('Erro ao salvar conclusão na nuvem.');
      }
    }
  };

  const salvarResultado = async (e) => {
    e.preventDefault();
    const km = Number(resultado.km.replace(',', '.'));
    const segundos = parseTimeToSeconds(resultado.tempo);
    if (!(km > 0) || !segundos) {
      showToast('Confira a distância e o tempo.');
      return;
    }
    const ok = await toggleWorkoutDone(resultado.workoutId, {
      km,
      tempo: resultado.tempo.trim()
    });
    if (ok) setResultado(null);
  };

  // ============================================================
  // RELATÓRIO MENSAL & EXPORTAÇÃO CSV (SEMANAS DO MÊS)
  // ============================================================
  const weeksInReportMonth = useMemo(() => getWeeksInMonth(reportMonth), [reportMonth]);

  const reportRows = useMemo(() => {
    return approvedAthletes.map((a) => {
      const weeklyWorkouts = workouts.filter(
        (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === a.grupo
      ).length;
      const available = weeklyWorkouts * weeksInReportMonth;
      const done = Object.values(completedWorkouts).filter(
        (c) => c.athleteId === a.id && c.month === reportMonth
      ).length;
      const pct = available > 0 ? Math.min(100, Math.round((done / available) * 100)) : 0;
      return { athlete: a, available, done, pct };
    });
  }, [approvedAthletes, workouts, completedWorkouts, reportMonth, weeksInReportMonth]);

  const handleExportCsv = () => {
    const header = [
      'Aluno',
      'Grupo',
      'VAN (km/h)',
      'Mês',
      'Semanas',
      'Concluídos',
      'Disponíveis',
      'Adesão (%)'
    ].join(';');
    const lines = reportRows.map((r) =>
      [
        r.athlete.nome,
        r.athlete.grupo,
        r.athlete.vanKmh,
        reportMonth,
        weeksInReportMonth,
        r.done,
        r.available,
        `${r.pct}%`
      ].join(';')
    );
    const csv = '\uFEFF' + [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `frequencia-descoberto-runners-${reportMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Relatório CSV exportado!');
  };

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* HEADER */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-tight leading-none">
                Descoberto Runners
              </h1>
              <p className="text-[11px] text-slate-400">Assessoria de Corrida</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                cloudReady
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
            >
              <Cloud className="w-3 h-3" />
              {cloudReady ? 'Nuvem ativa' : 'Conectando...'}
            </span>
            {view === 'home' ? (
              <button
                onClick={handleOpenCoachArea}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold border border-slate-700 transition"
              >
                <Lock className="w-3.5 h-3.5 text-orange-400" />
                Professor
              </button>
            ) : (
              <button
                onClick={() => {
                  try {
                    window.sessionStorage.removeItem('dr_active_student_id');
                  } catch {}
                  setView('home');
                  setActiveStudentId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold border border-slate-700"
              >
                <LogOut className="w-3.5 h-3.5 text-orange-400" />
                Sair
              </button>
            )}
          </div>
        </div>
      </header>

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl border border-slate-700 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* MODAL SENHA DO PROFESSOR */}
      {showCoachModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-orange-500" /> Acesso do Professor
              </h3>
              <button
                onClick={() => setShowCoachModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCoachLogin} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Senha do Professor
                </label>
                <input
                  type="password"
                  autoFocus
                  value={coachPinInput}
                  onChange={(e) => setCoachPinInput(e.target.value)}
                  placeholder="Digite sua senha"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                {coachPinError && (
                  <p className="text-xs font-bold text-rose-600 mt-1.5">{coachPinError}</p>
                )}
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black"
              >
                Entrar no Painel
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-
