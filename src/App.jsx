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
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-black text-slate-900">{confirmModal.title}</h3>
            <p className="text-xs text-slate-600">{confirmModal.message}</p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  fn();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TROCAR PIN (ALUNO) */}
      {showPinModal && activeStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-orange-500" /> Alterar meu PIN
              </h3>
              <button onClick={() => setShowPinModal(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleChangeOwnPin} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  PIN atual
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPinForm.current}
                  onChange={(e) =>
                    setNewPinForm({
                      ...newPinForm,
                      current: e.target.value.replace(/\D/g, '')
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm tracking-widest"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Novo PIN (4 dígitos)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPinForm.next}
                  onChange={(e) =>
                    setNewPinForm({
                      ...newPinForm,
                      next: e.target.value.replace(/\D/g, '')
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm tracking-widest"
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
              >
                Salvar Novo PIN
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR ALUNO (PROFESSOR) */}
      {editingAthlete && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Editar Aluno</h3>
              <button onClick={() => setEditingAthlete(null)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedAthlete} className="space-y-3">
              <input
                type="text"
                required
                value={editingAthlete.nome}
                onChange={(e) =>
                  setEditingAthlete({ ...editingAthlete, nome: e.target.value })
                }
                placeholder="Nome"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="tel"
                value={editingAthlete.whatsapp || ''}
                onChange={(e) =>
                  setEditingAthlete({ ...editingAthlete, whatsapp: e.target.value })
                }
                placeholder="WhatsApp"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={editingAthlete.grupo}
                  onChange={(e) =>
                    setEditingAthlete({ ...editingAthlete, grupo: e.target.value })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option>Performance</option>
                  <option>Intermediário</option>
                  <option>Iniciante</option>
                </select>
                <input
                  type="number"
                  step="0.1"
                  value={editingAthlete.vanKmh}
                  onChange={(e) =>
                    setEditingAthlete({ ...editingAthlete, vanKmh: e.target.value })
                  }
                  placeholder="VAN km/h"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
              >
                Salvar Alterações
              </button>
            </form>
          </div>
        </div>
      )}

      {resultado && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={salvarResultado} className="bg-white w-full max-w-sm rounded-2xl p-6 space-y-3">
            <h3 className="font-black">Como foi o treino?</h3>
            <label className="block text-sm font-bold">
              Distância (km)
              <input
                required
                inputMode="decimal"
                placeholder="8,5"
                value={resultado.km}
                onChange={(e) => setResultado({ ...resultado, km: e.target.value })}
                className="w-full px-3 py-3 rounded-xl border border-slate-300"
              />
            </label>
            <label className="block text-sm font-bold">
              Tempo (mm:ss ou h:mm:ss)
              <input
                required
                placeholder="42:30"
                value={resultado.tempo}
                onChange={(e) => setResultado({ ...resultado, tempo: e.target.value })}
                className="w-full px-3 py-3 rounded-xl border border-slate-300"
              />
            </label>
            <button className="w-full py-3 rounded-xl bg-orange-500 text-white font-black">
              Salvar
            </button>
            <button type="button" onClick={() => setResultado(null)} className="w-full text-sm underline">
              Cancelar
            </button>
          </form>
        </div>
      )}

      {/* CONTEÚDO PRINCIPAL */}
      <main className="max-w-5xl mx-auto px-4 py-6">
        {loadingData && (
          <div className="mb-4 text-center text-xs font-bold text-slate-500 py-6">
            Carregando dados da nuvem...
          </div>
        )}

        {/* ================= TELA INICIAL ================= */}
        {view === 'home' && (
          <div className="max-w-md mx-auto space-y-5">
            <div className="text-center space-y-1.5">
              <h2 className="text-2xl font-black text-slate-900">Portal do Atleta</h2>
              <p className="text-xs text-slate-500">
                Acesse seus treinos semanais, zonas de ritmo e calendário G10.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-2 grid grid-cols-2 gap-1">
              <button
                onClick={() => setHomeMode('login')}
                className={`py-2 rounded-xl text-xs font-black transition ${
                  homeMode === 'login'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Já sou aluno
              </button>
              <button
                onClick={() => setHomeMode('register')}
                className={`py-2 rounded-xl text-xs font-black transition ${
                  homeMode === 'register'
                    ? 'bg-orange-500 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Quero me cadastrar
              </button>
            </div>

            {homeMode === 'login' ? (
              <form
                onSubmit={handleStudentLogin}
                className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-4"
              >
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Selecione seu nome
                  </label>
                  <select
                    value={loginAthleteId}
                    onChange={(e) => setLoginAthleteId(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Escolha seu nome...</option>
                    {approvedAthletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} ({a.grupo})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Sua senha (4 dígitos)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm tracking-[0.5em] text-center font-black"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black"
                >
                  Entrar nos meus treinos
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleSelfRegister}
                className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                  <UserPlus className="w-4 h-4 text-orange-500" />
                  Autocadastro de Atleta
                </div>
                <input
                  type="text"
                  required
                  value={selfRegForm.nome}
                  onChange={(e) => setSelfRegForm({ ...selfRegForm, nome: e.target.value })}
                  placeholder="Nome completo"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
                <input
                  type="tel"
                  value={selfRegForm.whatsapp}
                  onChange={(e) =>
                    setSelfRegForm({ ...selfRegForm, whatsapp: e.target.value })
                  }
                  placeholder="WhatsApp (opcional)"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      Crie seu PIN (4 dígitos)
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
                          pin: e.target.value.replace(/\D/g, '')
                        })
                      }
                      placeholder="1234"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm tracking-widest text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      Objetivo principal
                    </label>
                    <select
                      value={selfRegForm.objetivo}
                      onChange={(e) =>
                        setSelfRegForm({ ...selfRegForm, objetivo: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>5km</option>
                      <option>10km</option>
                      <option>21km (Meia)</option>
                      <option>42km (Maratona)</option>
                      <option>Saúde / Emagrecimento</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-black"
                >
                  Enviar Cadastro para Aprovação
                </button>
              </form>
            )}
          </div>
        )}

        {/* ================= VISÃO DO ALUNO ================= */}
        {view === 'student' && activeStudent && (
          <div className="space-y-5">
            <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-black uppercase text-orange-400">
                  Grupo {activeStudent.grupo}
                </span>
                <h2 className="text-xl font-black mt-0.5">{activeStudent.nome}</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  VAN atual: <strong className="text-white">{activeStudent.vanKmh} km/h</strong> (
                  {formatPace(activeStudent.vanKmh)}/km)
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setShowPinModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
                >
                  <KeyRound className="w-3.5 h-3.5 text-orange-400" /> Trocar PIN
                </button>
                {[
                  { id: 'workouts', label: 'Treinos', icon: Activity },
                  { id: 'zones', label: 'Zonas', icon: Clock },
                  { id: 'calendar', label: 'Calendário', icon: Calendar }
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setStudentTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition ${
                        studentTab === t.id
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {studentTab === 'workouts' && (
              <div className="space-y-3">
                {workouts
                  .filter(
                    (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === activeStudent.grupo
                  )
                  .map((w) => {
                    const targetSpeed = (activeStudent.vanKmh * w.pctVan) / 100;
                    const isDone = !!completedWorkouts[
                      `${activeStudent.id}_${w.id}_${currentWeekKey}`
                    ];
                    return (
                      <div
                        key={w.id}
                        className={`bg-white border rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4 ${
                          isDone ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'
                        }`}
                      >
                        <div className="space-y-1 flex-1 min-w-[220px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                              {w.dia}
                            </span>
                            <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                              {w.tipo}
                            </span>
                          </div>
                          <h4 className="text-sm font-black text-slate-900">{w.titulo}</h4>
                          <p className="text-xs text-slate-600">{w.descricao}</p>
                          {w.tipo === 'Intervalado' && w.repeticoes && (
                            <p className="text-lg font-black text-slate-900">
                              {w.repeticoes} x {w.tiroMetros}m
                              <span className="text-xs text-slate-500">
                                {' '}• cada tiro em {formatPace((targetSpeed * 1000) / w.tiroMetros)}
                              </span>
                            </p>
                          )}
                          {w.tipo === 'Fartlek' && w.pctFraco ? (
                            <p className="text-xs font-bold text-orange-600">
                              Forte ({w.pctVan}%): {formatPace(targetSpeed)}/km • Fraco ({w.pctFraco}%):{' '}
                              {formatPace((activeStudent.vanKmh * w.pctFraco) / 100)}/km
                            </p>
                          ) : (
                            <p className="text-xs font-bold text-orange-600">
                              Ritmo alvo ({w.pctVan}% VAN): {formatPace(targetSpeed)}/km
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() =>
                            activeStudent.grupo === 'Performance' && !isDone
                              ? setResultado({ workoutId: w.id, km: '', tempo: '' })
                              : toggleWorkoutDone(w.id)
                          }
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition ${
                            isDone
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-slate-900 text-white hover:bg-slate-800'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {isDone ? 'Concluído' : 'Concluir'}
                        </button>
                      </div>
                    );
                  })}
                {!loadingData &&
                  workouts.filter(
                    (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === activeStudent.grupo
                  ).length === 0 && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
                      Nenhum treino cadastrado para o seu grupo ainda.
                    </div>
                  )}
              </div>
            )}

            {studentTab === 'zones' && (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase font-black">
                    <tr>
                      <th className="p-3">Zona</th>
                      <th className="p-3">% VAN</th>
                      <th className="p-3">Ritmo Alvo</th>
                      <th className="p-3 hidden sm:table-cell">Objetivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ZONES.map((z) => {
                      const spd = (activeStudent.vanKmh * z.pct) / 100;
                      return (
                        <tr key={z.name}>
                          <td className="p-3 font-black text-slate-900">{z.name}</td>
                          <td className="p-3 font-bold text-slate-600">{z.pct}%</td>
                          <td className="p-3 font-black text-orange-600">
                            {formatPace(spd)}/km
                          </td>
                          <td className="p-3 text-slate-500 hidden sm:table-cell">{z.desc}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {studentTab === 'calendar' && (
              <div className="space-y-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  {upcomingRaces.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-start gap-3"
                    >
                      <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                        <Trophy className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[11px] font-black uppercase text-orange-600">
                          {r.categoria} • {r.data}
                        </span>
                        <h4 className="text-sm font-black text-slate-900 mt-0.5">{r.nome}</h4>
                        <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" /> {r.cidade} • {r.distancias}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                {pastRaces.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-black uppercase text-slate-400">
                      Provas Passadas
                    </h4>
                    <div className="grid sm:grid-cols-2 gap-3 opacity-70">
                      {pastRaces.map((r) => (
                        <div
                          key={r.id}
                          className="bg-slate-100 border border-slate-200 rounded-2xl p-3 text-xs"
                        >
                          <span className="font-bold text-slate-500">
                            {r.data} • {r.categoria}
                          </span>
                          <p className="font-black text-slate-700">{r.nome}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= ÁREA DO PROFESSOR ================= */}
        {view === 'coach' && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'athletes', label: 'Alunos & Grupos', icon: Users },
                { id: 'van', label: 'Avaliador VAN', icon: Clock },
                { id: 'workouts', label: 'Prescrição & Grupos', icon: Activity },
                { id: 'races', label: 'Provas & G10', icon: Trophy },
                { id: 'reports', label: 'Relatórios & Frequência', icon: Download }
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setCoachTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition ${
                      coachTab === t.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* ABA: ALUNOS & GRUPOS */}
            {coachTab === 'athletes' && (
              <div className="space-y-5">
                {pendingAthletes.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
                    <h3 className="text-sm font-black text-amber-900 flex items-center gap-2">
                      <UserCheck className="w-4 h-4" /> Cadastros Pendentes de Aprovação (
                      {pendingAthletes.length})
                    </h3>
                    <div className="space-y-2">
                      {pendingAthletes.map((a) => (
                        <div
                          key={a.id}
                          className="bg-white border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-black text-slate-900">{a.nome}</p>
                            <p className="text-xs text-slate-500">
                              Objetivo: {a.objetivo} • WhatsApp: {a.whatsapp || 'N/I'}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {['Performance', 'Intermediário', 'Iniciante'].map((g) => (
                              <button
                                key={g}
                                onClick={() => handleApproveAthlete(a.id, g)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                              >
                                Aprovar ({g})
                              </button>
                            ))}
                            <button
                              onClick={() => handleRejectAthlete(a.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 text-[11px] font-bold"
                            >
                              Recusar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
                  <table className="w-full text-left text-xs min-w-[560px]">
                    <thead className="bg-slate-100 text-slate-600 uppercase font-black">
                      <tr>
                        <th className="p-3">Aluno</th>
                        <th className="p-3">Grupo</th>
                        <th className="p-3">VAN</th>
                        <th className="p-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {approvedAthletes.map((a) => (
                        <tr key={a.id}>
                          <td className="p-3 font-black text-slate-900">{a.nome}</td>
                          <td className="p-3">
                            <select
                              value={a.grupo}
                              onChange={(e) => handleChangeGroup(a.id, e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                            >
                              <option>Performance</option>
                              <option>Intermediário</option>
                              <option>Iniciante</option>
                            </select>
                          </td>
                          <td className="p-3 font-bold text-orange-600">
                            {a.vanKmh} km/h ({formatPace(a.vanKmh)}/km)
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <button
                              onClick={() => setEditingAthlete({ ...a })}
                              title="Editar aluno"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-orange-100 text-slate-600 hover:text-orange-600"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleResetStudentPin(a.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold"
                            >
                              Resetar PIN
                            </button>
                            <button
                              onClick={() =>
                                setConfirmModal({
                                  title: 'Excluir Aluno',
                                  message: `Tem certeza que deseja remover ${a.nome} da assessoria?`,
                                  onConfirm: () => handleRejectAthlete(a.id)
                                })
                              }
                              title="Excluir aluno"
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ABA: AVALIADOR DE VAN */}
            {coachTab === 'van' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4 max-w-xl">
                <h3 className="text-base font-black text-slate-900">
                  Calculadora / Atualização de VAN
                </h3>
                <div className="space-y-3">
                  <select
                    value={selectedVanAthlete?.id || ''}
                    onChange={(e) => handleSelectVanAthlete(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {approvedAthletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} — Atual: {a.vanKmh} km/h
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Distância (metros)
                      </label>
                      <select
                        value={testDistance}
                        onChange={(e) => setTestDistance(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                      >
                        <option value="3000">3.000m (Teste VAN)</option>
                        <option value="5000">5.000m (Prova)</option>
                        <option value="10000">10.000m (Prova)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Tempo (mm:ss)
                      </label>
                      <input
                        type="text"
                        value={testTime}
                        onChange={(e) => setTestTime(e.target.value)}
                        placeholder="12:30"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold text-slate-500 uppercase">
                      VAN Estimada
                    </p>
                    <p className="text-2xl font-black text-orange-600">
                      {predictedVanKmh} km/h
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Pace 100%</p>
                    <p className="text-lg font-black text-slate-900">
                      {formatPace(predictedVanKmh)}/km
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleApplyVan}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black"
                >
                  Atualizar VAN na Nuvem
                </button>
                {selectedVanAthlete &&
                  Array.isArray(selectedVanAthlete.vanHistory) &&
                  selectedVanAthlete.vanHistory.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <p className="text-[11px] font-black uppercase text-slate-500">
                        Histórico de VAN ({selectedVanAthlete.nome})
                      </p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {selectedVanAthlete.vanHistory.map((h, idx) => (
                          <div
                            key={`${h.data}_${idx}`}
                            className="flex items-center justify-between text-xs bg-slate-50 px-3 py-1.5 rounded-lg"
                          >
                            <span className="text-slate-500">{h.data}</span>
                            <span className="font-bold text-slate-700">
                              {h.distancia}m em {h.tempo}
                            </span>
                            <span className="font-black text-orange-600">
                              {h.vanKmh} km/h
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}

            {/* ABA: PRESCRIÇÃO & GRUPOS */}
            {coachTab === 'workouts' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddWorkout}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Plus className="w-4 h-4 text-orange-500" />
                      {editingWorkoutId ? 'Editar Treino' : 'Prescrever Novo Treino'}
                    </h3>
                    {editingWorkoutId && (
                      <button
                        type="button"
                        onClick={() => {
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
                        }}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800"
                      >
                        Cancelar edição
                      </button>
                    )}
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <select
                      value={workoutForm.dia}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, dia: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      {Object.keys(WEEK_DAY_ORDER).map((d) => (
                        <option key={d}>{d}</option>
                      ))}
                    </select>
                    <select
                      value={workoutForm.grupoAlvo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, grupoAlvo: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>Todos</option>
                      <option>Performance</option>
                      <option>Intermediário</option>
                      <option>Iniciante</option>
                    </select>
                    <select
                      value={workoutForm.tipo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, tipo: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>Intervalado</option>
                      <option>Fartlek</option>
                      <option>Contínuo / Rodagem</option>
                      <option>Tempo Run</option>
                      <option>Longão</option>
                      <option>Regenerativo</option>
                    </select>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={workoutForm.titulo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, titulo: e.target.value })
                      }
                      placeholder="Título do treino"
                      className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={workoutForm.distanciaKm || ''}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, distanciaKm: e.target.value })
                      }
                      placeholder="Distância (km)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="number"
                      min="50"
                      max="120"
                      value={workoutForm.pctVan}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, pctVan: e.target.value })
                      }
                      placeholder="% da VAN"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  {workoutForm.tipo === 'Intervalado' && (
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs font-bold">
                        Repetições
                        <input
                          type="number"
                          min="1"
                          placeholder="5"
                          value={workoutForm.repeticoes || ''}
                          onChange={(e) =>
                            setWorkoutForm({ ...workoutForm, repeticoes: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </label>
                      <label className="text-xs font-bold">
                        Distância do tiro (m)
                        <input
                          type="number"
                          min="50"
                          step="50"
                          placeholder="1000"
                          value={workoutForm.tiroMetros || ''}
                          onChange={(e) =>
                            setWorkoutForm({ ...workoutForm, tiroMetros: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </label>
                    </div>
                  )}
                  {workoutForm.tipo === 'Fartlek' && (
                    <label className="block text-xs font-bold">
                      % da VAN no ritmo fraco (o campo % da VAN acima é o forte)
                      <input
                        type="number"
                        min="40"
                        max="100"
                        placeholder="65"
                        value={workoutForm.pctFraco || ''}
                        onChange={(e) =>
                          setWorkoutForm({ ...workoutForm, pctFraco: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </label>
                  )}
                  <textarea
                    rows={2}
                    value={workoutForm.descricao}
                    onChange={(e) =>
                      setWorkoutForm({ ...workoutForm, descricao: e.target.value })
                    }
                    placeholder="Descrição detalhada (aquecimento, parte principal, pausa, desaquecimento)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-black"
                  >
                    {editingWorkoutId ? 'Salvar Alterações' : 'Publicar Treino'}
                  </button>
                </form>

                <div className="space-y-2">
                  {workouts.map((w) => (
                    <div
                      key={w.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="text-[11px] font-black uppercase text-orange-600">
                          {w.dia} • {w.grupoAlvo} • {w.tipo} ({w.pctVan}% VAN)
                        </span>
                        <h4 className="text-sm font-black text-slate-900">{w.titulo}</h4>
                        <p className="text-xs text-slate-500">{w.descricao}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleEditWorkout(w)}
                          title="Editar treino"
                          className="p-2 text-slate-400 hover:text-orange-600"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmModal({
                              title: 'Excluir Treino',
                              message: `Deseja excluir o treino "${w.titulo}"?`,
                              onConfirm: () => handleDeleteWorkout(w.id)
                            })
                          }
                          title="Excluir treino"
                          className="p-2 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ABA: PROVAS & G10 */}
            {coachTab === 'races' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddRace}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-orange-500" />
                      {editingRaceId ? 'Editar Prova' : 'Adicionar Prova / Etapa G10'}
                    </h3>
                    {editingRaceId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRaceId(null);
                          setRaceForm({
                            nome: '',
                            data: '',
                            cidade: 'Descoberto / MG',
                            distancias: '5km / 10km',
                            categoria: 'Etapa G10'
                          });
                        }}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800"
                      >
                        Cancelar edição
                      </button>
                    )}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={raceForm.nome}
                      onChange={(e) => setRaceForm({ ...raceForm, nome: e.target.value })}
                      placeholder="Nome da prova"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="date"
                      required
                      value={raceForm.data}
                      onChange={(e) => setRaceForm({ ...raceForm, data: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={raceForm.cidade}
                      onChange={(e) => setRaceForm({ ...raceForm, cidade: e.target.value })}
                      placeholder="Cidade / UF"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="text"
                      value={raceForm.distancias}
                      onChange={(e) =>
                        setRaceForm({ ...raceForm, distancias: e.target.value })
                      }
                      placeholder="Distâncias (ex.: 5km / 10km)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <select
                      value={raceForm.categoria}
                      onChange={(e) =>
                        setRaceForm({ ...raceForm, categoria: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>Etapa G10</option>
                      <option>Circuito Regional</option>
                      <option>Longão / Desafio</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
                  >
                    {editingRaceId ? 'Salvar Alterações' : 'Adicionar ao Calendário'}
                  </button>
                </form>

                <div className="space-y-2">
                  {races.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="text-[11px] font-black uppercase text-orange-600">
                          {r.categoria} • {r.data}
                        </span>
                        <h4 className="text-sm font-black text-slate-900">{r.nome}</h4>
                        <p className="text-xs text-slate-500">
                          {r.cidade} • {r.distancias}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleEditRace(r)}
                          title="Editar prova"
                          className="p-2 text-slate-400 hover:text-orange-600"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmModal({
                              title: 'Excluir Prova',
                              message: `Deseja remover "${r.nome}" do calendário?`,
                              onConfirm: () => handleDeleteRace(r.id)
                            })
                          }
                          title="Excluir prova"
                          className="p-2 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ABA: RELATÓRIOS & FREQUÊNCIA */}
            {coachTab === 'reports' && (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs space-y-2">
                  <h3 className="font-black">Resultados do grupo Performance</h3>
                  {Object.entries(completedWorkouts)
                    .filter(([, r]) => r.km && r.month === reportMonth)
                    .sort(([, a], [, b]) => b.completedAt.localeCompare(a.completedAt))
                    .map(([id, r]) => (
                      <p key={id}>
                        {r.completedAt.split('-').reverse().join('/')} •{' '}
                        <strong>{athletes.find((a) => a.id === r.athleteId)?.nome}</strong> •{' '}
                        {workouts.find((w) => w.id === r.workoutId)?.titulo || 'Treino removido'} •{' '}
                        {r.km} km em {r.tempo} (
                        {formatPace((r.km * 3600) / parseTimeToSeconds(r.tempo))}/km)
                      </p>
                    ))}
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <label className="text-xs font-black text-slate-700">
                      Mês de referência:
                    </label>
                    <input
                      type="month"
                      value={reportMonth}
                      onChange={(e) => setReportMonth(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                    />
                    <span className="text-[11px] text-slate-500 font-bold">
                      ({weeksInReportMonth} semanas)
                    </span>
                  </div>
                  <button
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                  >
                    <Download className="w-4 h-4" /> Exportar CSV (Excel)
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
                  <table className="w-full text-left text-xs min-w-[520px]">
                    <thead className="bg-slate-100 text-slate-600 uppercase font-black">
                      <tr>
                        <th className="p-3">Aluno</th>
                        <th className="p-3">Grupo</th>
                        <th className="p-3">Execução</th>
                        <th className="p-3">Adesão</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reportRows.map((row) => (
                        <tr key={row.athlete.id}>
                          <td className="p-3 font-black text-slate-900">{row.athlete.nome}</td>
                          <td className="p-3 text-slate-600">{row.athlete.grupo}</td>
                          <td className="p-3 font-bold">
                            {row.done} / {row.available} treinos
                          </td>
                          <td className="p-3 w-48">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-orange-500 rounded-full"
                                  style={{ width: `${row.pct}%` }}
                                />
                              </div>
                              <span className="font-black text-slate-700 w-9 text-right">
                                {row.pct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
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
}import React, { useEffect, useMemo, useState } from 'react';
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
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-black text-slate-900">{confirmModal.title}</h3>
            <p className="text-xs text-slate-600">{confirmModal.message}</p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  fn();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TROCAR PIN (ALUNO) */}
      {showPinModal && activeStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-orange-500" /> Alterar meu PIN
              </h3>
              <button onClick={() => setShowPinModal(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleChangeOwnPin} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  PIN atual
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPinForm.current}
                  onChange={(e) =>
                    setNewPinForm({
                      ...newPinForm,
                      current: e.target.value.replace(/\D/g, '')
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm tracking-widest"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Novo PIN (4 dígitos)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPinForm.next}
                  onChange={(e) =>
                    setNewPinForm({
                      ...newPinForm,
                      next: e.target.value.replace(/\D/g, '')
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm tracking-widest"
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
              >
                Salvar Novo PIN
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR ALUNO (PROFESSOR) */}
      {editingAthlete && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Editar Aluno</h3>
              <button onClick={() => setEditingAthlete(null)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedAthlete} className="space-y-3">
              <input
                type="text"
                required
                value={editingAthlete.nome}
                onChange={(e) =>
                  setEditingAthlete({ ...editingAthlete, nome: e.target.value })
                }
                placeholder="Nome"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="tel"
                value={editingAthlete.whatsapp || ''}
                onChange={(e) =>
                  setEditingAthlete({ ...editingAthlete, whatsapp: e.target.value })
                }
                placeholder="WhatsApp"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={editingAthlete.grupo}
                  onChange={(e) =>
                    setEditingAthlete({ ...editingAthlete, grupo: e.target.value })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option>Performance</option>
                  <option>Intermediário</option>
                  <option>Iniciante</option>
                </select>
                <input
                  type="number"
                  step="0.1"
                  value={editingAthlete.vanKmh}
                  onChange={(e) =>
                    setEditingAthlete({ ...editingAthlete, vanKmh: e.target.value })
                  }
                  placeholder="VAN km/h"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
              >
                Salvar Alterações
              </button>
            </form>
          </div>
        </div>
      )}

      {resultado && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={salvarResultado} className="bg-white w-full max-w-sm rounded-2xl p-6 space-y-3">
            <h3 className="font-black">Como foi o treino?</h3>
            <label className="block text-sm font-bold">
              Distância (km)
              <input
                required
                inputMode="decimal"
                placeholder="8,5"
                value={resultado.km}
                onChange={(e) => setResultado({ ...resultado, km: e.target.value })}
                className="w-full px-3 py-3 rounded-xl border border-slate-300"
              />
            </label>
            <label className="block text-sm font-bold">
              Tempo (mm:ss ou h:mm:ss)
              <input
                required
                placeholder="42:30"
                value={resultado.tempo}
                onChange={(e) => setResultado({ ...resultado, tempo: e.target.value })}
                className="w-full px-3 py-3 rounded-xl border border-slate-300"
              />
            </label>
            <button className="w-full py-3 rounded-xl bg-orange-500 text-white font-black">
              Salvar
            </button>
            <button type="button" onClick={() => setResultado(null)} className="w-full text-sm underline">
              Cancelar
            </button>
          </form>
        </div>
      )}

      {/* CONTEÚDO PRINCIPAL */}
      <main className="max-w-5xl mx-auto px-4 py-6">
        {loadingData && (
          <div className="mb-4 text-center text-xs font-bold text-slate-500 py-6">
            Carregando dados da nuvem...
          </div>
        )}

        {/* ================= TELA INICIAL ================= */}
        {view === 'home' && (
          <div className="max-w-md mx-auto space-y-5">
            <div className="text-center space-y-1.5">
              <h2 className="text-2xl font-black text-slate-900">Portal do Atleta</h2>
              <p className="text-xs text-slate-500">
                Acesse seus treinos semanais, zonas de ritmo e calendário G10.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-2 grid grid-cols-2 gap-1">
              <button
                onClick={() => setHomeMode('login')}
                className={`py-2 rounded-xl text-xs font-black transition ${
                  homeMode === 'login'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Já sou aluno
              </button>
              <button
                onClick={() => setHomeMode('register')}
                className={`py-2 rounded-xl text-xs font-black transition ${
                  homeMode === 'register'
                    ? 'bg-orange-500 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Quero me cadastrar
              </button>
            </div>

            {homeMode === 'login' ? (
              <form
                onSubmit={handleStudentLogin}
                className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-4"
              >
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Selecione seu nome
                  </label>
                  <select
                    value={loginAthleteId}
                    onChange={(e) => setLoginAthleteId(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Escolha seu nome...</option>
                    {approvedAthletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} ({a.grupo})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Sua senha (4 dígitos)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm tracking-[0.5em] text-center font-black"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black"
                >
                  Entrar nos meus treinos
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleSelfRegister}
                className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                  <UserPlus className="w-4 h-4 text-orange-500" />
                  Autocadastro de Atleta
                </div>
                <input
                  type="text"
                  required
                  value={selfRegForm.nome}
                  onChange={(e) => setSelfRegForm({ ...selfRegForm, nome: e.target.value })}
                  placeholder="Nome completo"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
                <input
                  type="tel"
                  value={selfRegForm.whatsapp}
                  onChange={(e) =>
                    setSelfRegForm({ ...selfRegForm, whatsapp: e.target.value })
                  }
                  placeholder="WhatsApp (opcional)"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      Crie seu PIN (4 dígitos)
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
                          pin: e.target.value.replace(/\D/g, '')
                        })
                      }
                      placeholder="1234"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm tracking-widest text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      Objetivo principal
                    </label>
                    <select
                      value={selfRegForm.objetivo}
                      onChange={(e) =>
                        setSelfRegForm({ ...selfRegForm, objetivo: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>5km</option>
                      <option>10km</option>
                      <option>21km (Meia)</option>
                      <option>42km (Maratona)</option>
                      <option>Saúde / Emagrecimento</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-black"
                >
                  Enviar Cadastro para Aprovação
                </button>
              </form>
            )}
          </div>
        )}

        {/* ================= VISÃO DO ALUNO ================= */}
        {view === 'student' && activeStudent && (
          <div className="space-y-5">
            <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-black uppercase text-orange-400">
                  Grupo {activeStudent.grupo}
                </span>
                <h2 className="text-xl font-black mt-0.5">{activeStudent.nome}</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  VAN atual: <strong className="text-white">{activeStudent.vanKmh} km/h</strong> (
                  {formatPace(activeStudent.vanKmh)}/km)
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setShowPinModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
                >
                  <KeyRound className="w-3.5 h-3.5 text-orange-400" /> Trocar PIN
                </button>
                {[
                  { id: 'workouts', label: 'Treinos', icon: Activity },
                  { id: 'zones', label: 'Zonas', icon: Clock },
                  { id: 'calendar', label: 'Calendário', icon: Calendar }
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setStudentTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition ${
                        studentTab === t.id
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {studentTab === 'workouts' && (
              <div className="space-y-3">
                {workouts
                  .filter(
                    (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === activeStudent.grupo
                  )
                  .map((w) => {
                    const targetSpeed = (activeStudent.vanKmh * w.pctVan) / 100;
                    const isDone = !!completedWorkouts[
                      `${activeStudent.id}_${w.id}_${currentWeekKey}`
                    ];
                    return (
                      <div
                        key={w.id}
                        className={`bg-white border rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4 ${
                          isDone ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'
                        }`}
                      >
                        <div className="space-y-1 flex-1 min-w-[220px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                              {w.dia}
                            </span>
                            <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                              {w.tipo}
                            </span>
                          </div>
                          <h4 className="text-sm font-black text-slate-900">{w.titulo}</h4>
                          <p className="text-xs text-slate-600">{w.descricao}</p>
                          {w.tipo === 'Intervalado' && w.repeticoes && (
                            <p className="text-lg font-black text-slate-900">
                              {w.repeticoes} x {w.tiroMetros}m
                              <span className="text-xs text-slate-500">
                                {' '}• cada tiro em {formatPace((targetSpeed * 1000) / w.tiroMetros)}
                              </span>
                            </p>
                          )}
                          {w.tipo === 'Fartlek' && w.pctFraco ? (
                            <p className="text-xs font-bold text-orange-600">
                              Forte ({w.pctVan}%): {formatPace(targetSpeed)}/km • Fraco ({w.pctFraco}%):{' '}
                              {formatPace((activeStudent.vanKmh * w.pctFraco) / 100)}/km
                            </p>
                          ) : (
                            <p className="text-xs font-bold text-orange-600">
                              Ritmo alvo ({w.pctVan}% VAN): {formatPace(targetSpeed)}/km
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() =>
                            activeStudent.grupo === 'Performance' && !isDone
                              ? setResultado({ workoutId: w.id, km: '', tempo: '' })
                              : toggleWorkoutDone(w.id)
                          }
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition ${
                            isDone
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-slate-900 text-white hover:bg-slate-800'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {isDone ? 'Concluído' : 'Concluir'}
                        </button>
                      </div>
                    );
                  })}
                {!loadingData &&
                  workouts.filter(
                    (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === activeStudent.grupo
                  ).length === 0 && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
                      Nenhum treino cadastrado para o seu grupo ainda.
                    </div>
                  )}
              </div>
            )}

            {studentTab === 'zones' && (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase font-black">
                    <tr>
                      <th className="p-3">Zona</th>
                      <th className="p-3">% VAN</th>
                      <th className="p-3">Ritmo Alvo</th>
                      <th className="p-3 hidden sm:table-cell">Objetivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ZONES.map((z) => {
                      const spd = (activeStudent.vanKmh * z.pct) / 100;
                      return (
                        <tr key={z.name}>
                          <td className="p-3 font-black text-slate-900">{z.name}</td>
                          <td className="p-3 font-bold text-slate-600">{z.pct}%</td>
                          <td className="p-3 font-black text-orange-600">
                            {formatPace(spd)}/km
                          </td>
                          <td className="p-3 text-slate-500 hidden sm:table-cell">{z.desc}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {studentTab === 'calendar' && (
              <div className="space-y-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  {upcomingRaces.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-start gap-3"
                    >
                      <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                        <Trophy className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[11px] font-black uppercase text-orange-600">
                          {r.categoria} • {r.data}
                        </span>
                        <h4 className="text-sm font-black text-slate-900 mt-0.5">{r.nome}</h4>
                        <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" /> {r.cidade} • {r.distancias}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                {pastRaces.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-black uppercase text-slate-400">
                      Provas Passadas
                    </h4>
                    <div className="grid sm:grid-cols-2 gap-3 opacity-70">
                      {pastRaces.map((r) => (
                        <div
                          key={r.id}
                          className="bg-slate-100 border border-slate-200 rounded-2xl p-3 text-xs"
                        >
                          <span className="font-bold text-slate-500">
                            {r.data} • {r.categoria}
                          </span>
                          <p className="font-black text-slate-700">{r.nome}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= ÁREA DO PROFESSOR ================= */}
        {view === 'coach' && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'athletes', label: 'Alunos & Grupos', icon: Users },
                { id: 'van', label: 'Avaliador VAN', icon: Clock },
                { id: 'workouts', label: 'Prescrição & Grupos', icon: Activity },
                { id: 'races', label: 'Provas & G10', icon: Trophy },
                { id: 'reports', label: 'Relatórios & Frequência', icon: Download }
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setCoachTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition ${
                      coachTab === t.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* ABA: ALUNOS & GRUPOS */}
            {coachTab === 'athletes' && (
              <div className="space-y-5">
                {pendingAthletes.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
                    <h3 className="text-sm font-black text-amber-900 flex items-center gap-2">
                      <UserCheck className="w-4 h-4" /> Cadastros Pendentes de Aprovação (
                      {pendingAthletes.length})
                    </h3>
                    <div className="space-y-2">
                      {pendingAthletes.map((a) => (
                        <div
                          key={a.id}
                          className="bg-white border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-black text-slate-900">{a.nome}</p>
                            <p className="text-xs text-slate-500">
                              Objetivo: {a.objetivo} • WhatsApp: {a.whatsapp || 'N/I'}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {['Performance', 'Intermediário', 'Iniciante'].map((g) => (
                              <button
                                key={g}
                                onClick={() => handleApproveAthlete(a.id, g)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                              >
                                Aprovar ({g})
                              </button>
                            ))}
                            <button
                              onClick={() => handleRejectAthlete(a.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 text-[11px] font-bold"
                            >
                              Recusar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
                  <table className="w-full text-left text-xs min-w-[560px]">
                    <thead className="bg-slate-100 text-slate-600 uppercase font-black">
                      <tr>
                        <th className="p-3">Aluno</th>
                        <th className="p-3">Grupo</th>
                        <th className="p-3">VAN</th>
                        <th className="p-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {approvedAthletes.map((a) => (
                        <tr key={a.id}>
                          <td className="p-3 font-black text-slate-900">{a.nome}</td>
                          <td className="p-3">
                            <select
                              value={a.grupo}
                              onChange={(e) => handleChangeGroup(a.id, e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                            >
                              <option>Performance</option>
                              <option>Intermediário</option>
                              <option>Iniciante</option>
                            </select>
                          </td>
                          <td className="p-3 font-bold text-orange-600">
                            {a.vanKmh} km/h ({formatPace(a.vanKmh)}/km)
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <button
                              onClick={() => setEditingAthlete({ ...a })}
                              title="Editar aluno"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-orange-100 text-slate-600 hover:text-orange-600"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleResetStudentPin(a.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold"
                            >
                              Resetar PIN
                            </button>
                            <button
                              onClick={() =>
                                setConfirmModal({
                                  title: 'Excluir Aluno',
                                  message: `Tem certeza que deseja remover ${a.nome} da assessoria?`,
                                  onConfirm: () => handleRejectAthlete(a.id)
                                })
                              }
                              title="Excluir aluno"
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ABA: AVALIADOR DE VAN */}
            {coachTab === 'van' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4 max-w-xl">
                <h3 className="text-base font-black text-slate-900">
                  Calculadora / Atualização de VAN
                </h3>
                <div className="space-y-3">
                  <select
                    value={selectedVanAthlete?.id || ''}
                    onChange={(e) => handleSelectVanAthlete(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {approvedAthletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} — Atual: {a.vanKmh} km/h
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Distância (metros)
                      </label>
                      <select
                        value={testDistance}
                        onChange={(e) => setTestDistance(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                      >
                        <option value="3000">3.000m (Teste VAN)</option>
                        <option value="5000">5.000m (Prova)</option>
                        <option value="10000">10.000m (Prova)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Tempo (mm:ss)
                      </label>
                      <input
                        type="text"
                        value={testTime}
                        onChange={(e) => setTestTime(e.target.value)}
                        placeholder="12:30"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold text-slate-500 uppercase">
                      VAN Estimada
                    </p>
                    <p className="text-2xl font-black text-orange-600">
                      {predictedVanKmh} km/h
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Pace 100%</p>
                    <p className="text-lg font-black text-slate-900">
                      {formatPace(predictedVanKmh)}/km
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleApplyVan}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black"
                >
                  Atualizar VAN na Nuvem
                </button>
                {selectedVanAthlete &&
                  Array.isArray(selectedVanAthlete.vanHistory) &&
                  selectedVanAthlete.vanHistory.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <p className="text-[11px] font-black uppercase text-slate-500">
                        Histórico de VAN ({selectedVanAthlete.nome})
                      </p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {selectedVanAthlete.vanHistory.map((h, idx) => (
                          <div
                            key={`${h.data}_${idx}`}
                            className="flex items-center justify-between text-xs bg-slate-50 px-3 py-1.5 rounded-lg"
                          >
                            <span className="text-slate-500">{h.data}</span>
                            <span className="font-bold text-slate-700">
                              {h.distancia}m em {h.tempo}
                            </span>
                            <span className="font-black text-orange-600">
                              {h.vanKmh} km/h
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}

            {/* ABA: PRESCRIÇÃO & GRUPOS */}
            {coachTab === 'workouts' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddWorkout}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Plus className="w-4 h-4 text-orange-500" />
                      {editingWorkoutId ? 'Editar Treino' : 'Prescrever Novo Treino'}
                    </h3>
                    {editingWorkoutId && (
                      <button
                        type="button"
                        onClick={() => {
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
                        }}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800"
                      >
                        Cancelar edição
                      </button>
                    )}
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <select
                      value={workoutForm.dia}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, dia: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      {Object.keys(WEEK_DAY_ORDER).map((d) => (
                        <option key={d}>{d}</option>
                      ))}
                    </select>
                    <select
                      value={workoutForm.grupoAlvo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, grupoAlvo: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>Todos</option>
                      <option>Performance</option>
                      <option>Intermediário</option>
                      <option>Iniciante</option>
                    </select>
                    <select
                      value={workoutForm.tipo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, tipo: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>Intervalado</option>
                      <option>Fartlek</option>
                      <option>Contínuo / Rodagem</option>
                      <option>Tempo Run</option>
                      <option>Longão</option>
                      <option>Regenerativo</option>
                    </select>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={workoutForm.titulo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, titulo: e.target.value })
                      }
                      placeholder="Título do treino"
                      className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={workoutForm.distanciaKm || ''}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, distanciaKm: e.target.value })
                      }
                      placeholder="Distância (km)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="number"
                      min="50"
                      max="120"
                      value={workoutForm.pctVan}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, pctVan: e.target.value })
                      }
                      placeholder="% da VAN"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  {workoutForm.tipo === 'Intervalado' && (
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs font-bold">
                        Repetições
                        <input
                          type="number"
                          min="1"
                          placeholder="5"
                          value={workoutForm.repeticoes || ''}
                          onChange={(e) =>
                            setWorkoutForm({ ...workoutForm, repeticoes: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </label>
                      <label className="text-xs font-bold">
                        Distância do tiro (m)
                        <input
                          type="number"
                          min="50"
                          step="50"
                          placeholder="1000"
                          value={workoutForm.tiroMetros || ''}
                          onChange={(e) =>
                            setWorkoutForm({ ...workoutForm, tiroMetros: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </label>
                    </div>
                  )}
                  {workoutForm.tipo === 'Fartlek' && (
                    <label className="block text-xs font-bold">
                      % da VAN no ritmo fraco (o campo % da VAN acima é o forte)
                      <input
                        type="number"
                        min="40"
                        max="100"
                        placeholder="65"
                        value={workoutForm.pctFraco || ''}
                        onChange={(e) =>
                          setWorkoutForm({ ...workoutForm, pctFraco: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </label>
                  )}
                  <textarea
                    rows={2}
                    value={workoutForm.descricao}
                    onChange={(e) =>
                      setWorkoutForm({ ...workoutForm, descricao: e.target.value })
                    }
                    placeholder="Descrição detalhada (aquecimento, parte principal, pausa, desaquecimento)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-black"
                  >
                    {editingWorkoutId ? 'Salvar Alterações' : 'Publicar Treino'}
                  </button>
                </form>

                <div className="space-y-2">
                  {workouts.map((w) => (
                    <div
                      key={w.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="text-[11px] font-black uppercase text-orange-600">
                          {w.dia} • {w.grupoAlvo} • {w.tipo} ({w.pctVan}% VAN)
                        </span>
                        <h4 className="text-sm font-black text-slate-900">{w.titulo}</h4>
                        <p className="text-xs text-slate-500">{w.descricao}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleEditWorkout(w)}
                          title="Editar treino"
                          className="p-2 text-slate-400 hover:text-orange-600"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmModal({
                              title: 'Excluir Treino',
                              message: `Deseja excluir o treino "${w.titulo}"?`,
                              onConfirm: () => handleDeleteWorkout(w.id)
                            })
                          }
                          title="Excluir treino"
                          className="p-2 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ABA: PROVAS & G10 */}
            {coachTab === 'races' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddRace}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-orange-500" />
                      {editingRaceId ? 'Editar Prova' : 'Adicionar Prova / Etapa G10'}
                    </h3>
                    {editingRaceId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRaceId(null);
                          setRaceForm({
                            nome: '',
                            data: '',
                            cidade: 'Descoberto / MG',
                            distancias: '5km / 10km',
                            categoria: 'Etapa G10'
                          });
                        }}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800"
                      >
                        Cancelar edição
                      </button>
                    )}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={raceForm.nome}
                      onChange={(e) => setRaceForm({ ...raceForm, nome: e.target.value })}
                      placeholder="Nome da prova"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="date"
                      required
                      value={raceForm.data}
                      onChange={(e) => setRaceForm({ ...raceForm, data: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={raceForm.cidade}
                      onChange={(e) => setRaceForm({ ...raceForm, cidade: e.target.value })}
                      placeholder="Cidade / UF"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="text"
                      value={raceForm.distancias}
                      onChange={(e) =>
                        setRaceForm({ ...raceForm, distancias: e.target.value })
                      }
                      placeholder="Distâncias (ex.: 5km / 10km)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <select
                      value={raceForm.categoria}
                      onChange={(e) =>
                        setRaceForm({ ...raceForm, categoria: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>Etapa G10</option>
                      <option>Circuito Regional</option>
                      <option>Longão / Desafio</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
                  >
                    {editingRaceId ? 'Salvar Alterações' : 'Adicionar ao Calendário'}
                  </button>
                </form>

                <div className="space-y-2">
                  {races.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="text-[11px] font-black uppercase text-orange-600">
                          {r.categoria} • {r.data}
                        </span>
                        <h4 className="text-sm font-black text-slate-900">{r.nome}</h4>
                        <p className="text-xs text-slate-500">
                          {r.cidade} • {r.distancias}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleEditRace(r)}
                          title="Editar prova"
                          className="p-2 text-slate-400 hover:text-orange-600"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmModal({
                              title: 'Excluir Prova',
                              message: `Deseja remover "${r.nome}" do calendário?`,
                              onConfirm: () => handleDeleteRace(r.id)
                            })
                          }
                          title="Excluir prova"
                          className="p-2 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ABA: RELATÓRIOS & FREQUÊNCIA */}
            {coachTab === 'reports' && (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs space-y-2">
                  <h3 className="font-black">Resultados do grupo Performance</h3>
                  {Object.entries(completedWorkouts)
                    .filter(([, r]) => r.km && r.month === reportMonth)
                    .sort(([, a], [, b]) => b.completedAt.localeCompare(a.completedAt))
                    .map(([id, r]) => (
                      <p key={id}>
                        {r.completedAt.split('-').reverse().join('/')} •{' '}
                        <strong>{athletes.find((a) => a.id === r.athleteId)?.nome}</strong> •{' '}
                        {workouts.find((w) => w.id === r.workoutId)?.titulo || 'Treino removido'} •{' '}
                        {r.km} km em {r.tempo} (
                        {formatPace((r.km * 3600) / parseTimeToSeconds(r.tempo))}/km)
                      </p>
                    ))}
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <label className="text-xs font-black text-slate-700">
                      Mês de referência:
                    </label>
                    <input
                      type="month"
                      value={reportMonth}
                      onChange={(e) => setReportMonth(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                    />
                    <span className="text-[11px] text-slate-500 font-bold">
                      ({weeksInReportMonth} semanas)
                    </span>
                  </div>
                  <button
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                  >
                    <Download className="w-4 h-4" /> Exportar CSV (Excel)
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
                  <table className="w-full text-left text-xs min-w-[520px]">
                    <thead className="bg-slate-100 text-slate-600 uppercase font-black">
                      <tr>
                        <th className="p-3">Aluno</th>
                        <th className="p-3">Grupo</th>
                        <th className="p-3">Execução</th>
                        <th className="p-3">Adesão</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reportRows.map((row) => (
                        <tr key={row.athlete.id}>
                          <td className="p-3 font-black text-slate-900">{row.athlete.nome}</td>
                          <td className="p-3 text-slate-600">{row.athlete.grupo}</td>
                          <td className="p-3 font-bold">
                            {row.done} / {row.available} treinos
                          </td>
                          <td className="p-3 w-48">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-orange-500 rounded-full"
                                  style={{ width: `${row.pct}%` }}
                                />
                              </div>
                              <span className="font-black text-slate-700 w-9 text-right">
                                {row.pct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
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
