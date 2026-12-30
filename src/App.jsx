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
  Award,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cloud,
  Download,
  Flag,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';

// ============================================================
// CONFIGURAÇÃO DO FIREBASE (NUVEM REAL - DESCOBERTO RUNNERS)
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

const COACH_PIN = '0113';

// ============================================================
// UTILITÁRIOS DE RITMO / VAN
// ============================================================
const formatPace = (speedKmh) => {
  if (!speedKmh || speedKmh <= 0) return '--:--';
  const totalSeconds = Math.round(3600 / speedKmh);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

const formatSplitTime = (distanceMeters, speedKmh) => {
  if (!distanceMeters || !speedKmh || speedKmh <= 0) return '--:--';
  const speedMs = speedKmh / 3.6;
  const totalSeconds = Math.round(distanceMeters / speedMs);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

const parseTimeToSeconds = (timeStr) => {
  const parts = String(timeStr || '')
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
};

const getCurrentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

// ============================================================
// DADOS INICIAIS (FALLBACK CASO O BANCO ESTEJA VAZIO)
// ============================================================
const INITIAL_ATHLETES = [
  {
    id: 'a_1',
    nome: 'Jhonatan Silva',
    whatsapp: '(32) 99999-0001',
    grupo: 'Performance',
    vanKmh: 15.2,
    pin: '1234',
    status: 'aprovado',
    ultimaAvaliacao: '2026-12-10'
  },
  {
    id: 'a_2',
    nome: 'Mariana Souza',
    whatsapp: '(32) 99999-0002',
    grupo: 'Intermediário',
    vanKmh: 12.6,
    pin: '2222',
    status: 'aprovado',
    ultimaAvaliacao: '2026-12-08'
  },
  {
    id: 'a_3',
    nome: 'Carlos Eduardo',
    whatsapp: '(32) 99999-0003',
    grupo: 'Iniciante',
    vanKmh: 10.4,
    pin: '3333',
    status: 'aprovado',
    ultimaAvaliacao: '2026-12-05'
  }
];

const INITIAL_WORKOUTS = [
  {
    id: 'w_1',
    dia: 'Terça-feira',
    titulo: 'Tiros de 1000m (VO2 Máx)',
    grupoAlvo: 'Performance',
    tipo: 'Intervalado',
    pctVan: 95,
    tiroMetros: 1000,
    descricao: 'Aq. 15 min + 5x 1000m a 95% da VAN (rec. 2 min trotando) + desaq. 10 min.'
  },
  {
    id: 'w_2',
    dia: 'Quinta-feira',
    titulo: 'Fartlek Pirâmide',
    grupoAlvo: 'Todos',
    tipo: 'Fartlek',
    pctVan: 88,
    tiroMetros: 400,
    descricao: 'Aq. 10 min + 1-2-3-2-1 min forte / mesmo tempo leve + desaq. 10 min.'
  },
  {
    id: 'w_3',
    dia: 'Sábado',
    titulo: 'Longão Rodagem Base',
    grupoAlvo: 'Todos',
    tipo: 'Longão',
    pctVan: 75,
    tiroMetros: 1000,
    descricao: 'Corrida contínua confortável mantendo respiração controlada.'
  }
];

const INITIAL_RACES = [
  {
    id: 'r_1',
    nome: '1ª Etapa Circuito G10',
    data: '2027-01-24',
    cidade: 'Descoberto / MG',
    distancias: '5km / 10km',
    categoria: 'Etapa G10'
  },
  {
    id: 'r_2',
    nome: 'Corrida da Cidade',
    data: '2027-02-14',
    cidade: 'São João Nepomuceno / MG',
    distancias: '6km',
    categoria: 'Circuito Regional'
  }
];

export default function App() {
  // Nuvem / Autenticação
  const [user, setUser] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);

  // Dados principais
  const [athletes, setAthletes] = useState(INITIAL_ATHLETES);
  const [workouts, setWorkouts] = useState(INITIAL_WORKOUTS);
  const [races, setRaces] = useState(INITIAL_RACES);
  const [completedWorkouts, setCompletedWorkouts] = useState({});

  // Navegação e sessão
  const [view, setView] = useState('home'); // 'home' | 'student' | 'coach'
  const [activeStudentId, setActiveStudentId] = useState(null);
  const [studentTab, setStudentTab] = useState('workouts'); // 'workouts' | 'zones' | 'calendar'
  const [coachTab, setCoachTab] = useState('athletes'); // 'athletes' | 'van' | 'workouts' | 'races' | 'reports'

  // Modais e mensagens
  const [toast, setToast] = useState(null);
  const [showCoachModal, setShowCoachModal] = useState(false);
  const [coachPinInput, setCoachPinInput] = useState('');
  const [coachPinError, setCoachPinError] = useState('');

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

  // Avaliador de VAN
  const [vanAthleteId, setVanAthleteId] = useState('a_1');
  const [testDistance, setTestDistance] = useState('3000');
  const [testTime, setTestTime] = useState('12:30');

  // Formulário de Treinos (com modo edição)
  const [workoutForm, setWorkoutForm] = useState({
    dia: 'Terça-feira',
    titulo: '',
    grupoAlvo: 'Todos',
    tipo: 'Intervalado',
    pctVan: 95,
    tiroMetros: 1000,
    descricao: ''
  });
  const [editingWorkoutId, setEditingWorkoutId] = useState(null);

  // Formulário de Provas & G10 (com modo edição)
  const [raceForm, setRaceForm] = useState({
    nome: '',
    data: '',
    cidade: 'Descoberto / MG',
    distancias: '5km / 10km',
    categoria: 'Etapa G10'
  });
  const [editingRaceId, setEditingRaceId] = useState(null);

  // Relatório mensal
  const [reportMonth, setReportMonth] = useState(getCurrentMonthKey());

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
      if (currentUser) setCloudReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    const basePath = ['artifacts', appId, 'public', 'data'];

    const unsubAthletes = onSnapshot(
      collection(db, ...basePath, 'athletes'),
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setAthletes(list);
        }
      },
      (err) => console.error('Erro ao ouvir atletas:', err)
    );

    const unsubWorkouts = onSnapshot(
      collection(db, ...basePath, 'workouts'),
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setWorkouts(list);
        }
      },
      (err) => console.error('Erro ao ouvir treinos:', err)
    );

    const unsubRaces = onSnapshot(
      collection(db, ...basePath, 'races'),
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (a.data || '').localeCompare(b.data || ''));
          setRaces(list);
        }
      },
      (err) => console.error('Erro ao ouvir provas:', err)
    );

    const unsubCompleted = onSnapshot(
      collection(db, ...basePath, 'completedWorkouts'),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data();
        });
        setCompletedWorkouts(map);
      },
      (err) => console.error('Erro ao ouvir treinos concluídos:', err)
    );

    return () => {
      unsubAthletes();
      unsubWorkouts();
      unsubRaces();
      unsubCompleted();
    };
  }, [user]);

  // ============================================================
  // COMPUTED / MEMOS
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
    () => athletes.find((a) => a.id === activeStudentId) || null,
    [athletes, activeStudentId]
  );

  const selectedVanAthlete = useMemo(
    () => approvedAthletes.find((a) => a.id === vanAthleteId) || approvedAthletes[0] || null,
    [approvedAthletes, vanAthleteId]
  );

  const testSpeedKmh = useMemo(() => {
    const dist = Number(testDistance);
    const secs = parseTimeToSeconds(testTime);
    if (!dist || !secs) return 0;
    return (dist / secs) * 3.6;
  }, [testDistance, testTime]);

  const predictedVanKmh = useMemo(() => {
    if (!testSpeedKmh) return 0;
    const dist = Number(testDistance);
    let factor = 1.0;
    if (dist <= 1600) factor = 0.94;
    else if (dist <= 3000) factor = 1.0;
    else if (dist <= 5000) factor = 1.06;
    else factor = 1.12;
    return Number((testSpeedKmh * factor).toFixed(1));
  }, [testDistance, testSpeedKmh]);

  // ============================================================
  // HANDLERS: ACESSO DO PROFESSOR & ALUNO
  // ============================================================
  const handleOpenCoachArea = () => {
    setCoachPinInput('');
    setCoachPinError('');
    setShowCoachModal(true);
  };

  const handleCoachLogin = (e) => {
    e.preventDefault();
    if (coachPinInput === COACH_PIN) {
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
    const newAthlete = {
      id: `a_${Date.now()}`,
      nome: selfRegForm.nome.trim(),
      whatsapp: selfRegForm.whatsapp.trim(),
      pin: selfRegForm.pin,
      objetivo: selfRegForm.objetivo,
      grupo: 'Iniciante',
      vanKmh: 10.0,
      status: 'pendente',
      ultimaAvaliacao: new Date().toISOString().slice(0, 10)
    };
    setAthletes((prev) => [newAthlete, ...prev]);
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', newAthlete.id),
          newAthlete
        );
      } catch (err) {
        console.error('Erro ao salvar autocadastro na nuvem:', err);
      }
    }
    setSelfRegForm({ nome: '', whatsapp: '', pin: '', objetivo: '5km' });
    setHomeMode('login');
    showToast('Cadastro enviado para aprovação do professor!');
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
    setActiveStudentId(athlete.id);
    setLoginPin('');
    setStudentTab('workouts');
    setView('student');
    showToast(`Bons treinos, ${athlete.nome.split(' ')[0]}!`);
  };

  // ============================================================
  // HANDLERS: GESTÃO DE ALUNOS & VAN
  // ============================================================
  const handleApproveAthlete = async (athleteId, grupo) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target) return;
    const updated = { ...target, status: 'aprovado', grupo };
    setAthletes((prev) => prev.map((a) => (a.id === athleteId ? updated : a)));
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
          updated
        );
      } catch (err) {
        console.error('Erro ao aprovar aluno:', err);
      }
    }
    showToast(`${target.nome} aprovado no grupo ${grupo}!`);
  };

  const handleRejectAthlete = async (athleteId) => {
    setAthletes((prev) => prev.filter((a) => a.id !== athleteId));
    if (user) {
      try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId));
      } catch (err) {
        console.error('Erro ao recusar aluno:', err);
      }
    }
    showToast('Cadastro removido.');
  };

  const handleChangeGroup = async (athleteId, novoGrupo) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target) return;
    const updated = { ...target, grupo: novoGrupo };
    setAthletes((prev) => prev.map((a) => (a.id === athleteId ? updated : a)));
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
          updated
        );
      } catch (err) {
        console.error('Erro ao alterar grupo:', err);
      }
    }
    showToast(`Grupo alterado para ${novoGrupo}.`);
  };

  const handleResetStudentPin = async (athleteId) => {
    const target = athletes.find((a) => a.id === athleteId);
    if (!target) return;
    const updated = { ...target, pin: '0000' };
    setAthletes((prev) => prev.map((a) => (a.id === athleteId ? updated : a)));
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', athleteId),
          updated
        );
      } catch (err) {
        console.error('Erro ao resetar PIN:', err);
      }
    }
    showToast(`PIN de ${target.nome} resetado para 0000.`);
  };

  const handleSelectVanAthlete = (id) => {
    setVanAthleteId(id);
  };

  const handleApplyVan = async () => {
    if (!selectedVanAthlete || !predictedVanKmh) return;
    const updated = {
      ...selectedVanAthlete,
      vanKmh: predictedVanKmh,
      ultimaAvaliacao: new Date().toISOString().slice(0, 10)
    };
    setAthletes((prev) =>
      prev.map((a) => (a.id === selectedVanAthlete.id ? updated : a))
    );
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'athletes', selectedVanAthlete.id),
          updated
        );
      } catch (err) {
        console.error('Erro ao atualizar VAN na nuvem:', err);
      }
    }
    showToast(`VAN de ${selectedVanAthlete.nome} atualizada para ${predictedVanKmh} km/h!`);
  };

  // ============================================================
  // HANDLERS: TREINOS (CRIAR, EDITAR, EXCLUIR)
  // ============================================================
  const handleAddWorkout = async (e) => {
    e.preventDefault();
    if (!workoutForm.titulo.trim()) return;
    const isEditing = !!editingWorkoutId;
    const targetId = editingWorkoutId || `w_${Date.now()}`;
    const payload = {
      id: targetId,
      ...workoutForm,
      titulo: workoutForm.titulo.trim(),
      pctVan: Number(workoutForm.pctVan) || 80,
      tiroMetros: Number(workoutForm.tiroMetros) || 1000
    };
    setWorkouts((prev) =>
      isEditing ? prev.map((w) => (w.id === targetId ? payload : w)) : [payload, ...prev]
    );
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'workouts', targetId),
          payload
        );
      } catch (err) {
        console.error('Erro ao salvar treino na nuvem:', err);
      }
    }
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
      descricao: w.descricao || ''
    });
  };

  const handleDeleteWorkout = async (id) => {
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

  // ============================================================
  // HANDLERS: PROVAS & G10 (CRIAR, EDITAR, EXCLUIR)
  // ============================================================
  const handleAddRace = async (e) => {
    e.preventDefault();
    if (!raceForm.nome.trim() || !raceForm.data) return;
    const isEditing = !!editingRaceId;
    const targetId = editingRaceId || `r_${Date.now()}`;
    const payload = {
      id: targetId,
      ...raceForm,
      nome: raceForm.nome.trim()
    };
    setRaces((prev) => {
      const updated = isEditing
        ? prev.map((r) => (r.id === targetId ? payload : r))
        : [payload, ...prev];
      return updated.sort((a, b) => a.data.localeCompare(b.data));
    });
    if (user) {
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'races', targetId),
          payload
        );
      } catch (err) {
        console.error('Erro ao salvar prova na nuvem:', err);
      }
    }
    setEditingRaceId(null);
    setRaceForm({
      nome: '',
      data: '',
      cidade: 'Descoberto / MG',
      distancias: '5km / 10km',
      categoria: 'Etapa G10'
    });
    showToast(isEditing ? 'Prova atualizada na nuvem!' : 'Prova adicionada e salva na nuvem!');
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
  };

  const handleDeleteRace = async (id) => {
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

  // ============================================================
  // HANDLER: CONCLUIR TREINO (ALUNO)
  // ============================================================
  const toggleWorkoutDone = async (workoutId) => {
    if (!activeStudent) return;
    const key = `${activeStudent.id}_${workoutId}`;
    const alreadyDone = !!completedWorkouts[key];
    if (alreadyDone) {
      setCompletedWorkouts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      if (user) {
        try {
          await deleteDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'completedWorkouts', key)
          );
        } catch (err) {
          console.error('Erro ao desmarcar treino:', err);
        }
      }
      showToast('Treino desmarcado.');
    } else {
      const record = {
        athleteId: activeStudent.id,
        workoutId,
        month: getCurrentMonthKey(),
        completedAt: new Date().toISOString()
      };
      setCompletedWorkouts((prev) => ({ ...prev, [key]: record }));
      if (user) {
        try {
          await setDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'completedWorkouts', key),
            record
          );
        } catch (err) {
          console.error('Erro ao salvar conclusão:', err);
        }
      }
      showToast('Treino concluído e salvo na nuvem!');
    }
  };

  // ============================================================
  // RELATÓRIO MENSAL & EXPORTAÇÃO CSV
  // ============================================================
  const reportRows = useMemo(() => {
    return approvedAthletes.map((a) => {
      const available = workouts.filter(
        (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === a.grupo
      ).length;
      const done = Object.values(completedWorkouts).filter(
        (c) => c.athleteId === a.id && (!c.month || c.month === reportMonth)
      ).length;
      const pct = available > 0 ? Math.min(100, Math.round((done / available) * 100)) : 0;
      return { athlete: a, available, done, pct };
    });
  }, [approvedAthletes, workouts, completedWorkouts, reportMonth]);

  const handleExportCsv = () => {
    const header = 'Aluno;Grupo;VAN (km/h);Treinos Concluidos;Treinos Disponiveis;Adesao (%)\n';
    const body = reportRows
      .map(
        (r) =>
          `${r.athlete.nome};${r.athlete.grupo};${r.athlete.vanKmh};${r.done};${r.available};${r.pct}%`
      )
      .join('\n');
    const blob = new Blob([`\uFEFF${header}${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `frequencia-descoberto-runners-${reportMonth}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Planilha CSV exportada!');
  };

  // ============================================================
  // RENDERIZAÇÃO
  // ============================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* HEADER */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            onClick={() => setView('home')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-orange-500 flex items-center justify-center shadow-sm">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-black tracking-tight leading-none">
                Descoberto Runners
              </h1>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider mt-0.5">
                Assessoria de Corrida
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                cloudReady
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              {cloudReady ? 'Nuvem ativa' : 'Conectando...'}
            </span>

            {view === 'home' ? (
              <button
                onClick={handleOpenCoachArea}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold border border-slate-700"
              >
                <Lock className="w-3.5 h-3.5 text-orange-400" />
                Professor
              </button>
            ) : (
              <button
                onClick={() => {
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
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-xl shadow-xl border border-slate-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* MODAL SENHA DO PROFESSOR */}
      {showCoachModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-orange-500" /> Área do Professor
              </h2>
              <button
                onClick={() => setShowCoachModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCoachLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Senha de Acesso
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={coachPinInput}
                  onChange={(e) => setCoachPinInput(e.target.value)}
                  placeholder="Digite a senha"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  autoFocus
                />
                {coachPinError && (
                  <p className="text-xs font-semibold text-rose-600 mt-1">{coachPinError}</p>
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

      {/* CONTEÚDO PRINCIPAL */}
      <main className="max-w-5xl mx-auto px-4 py-6">
        {/* ================= TELA INICIAL ================= */}
        {view === 'home' && (
          <div className="max-w-md mx-auto space-y-5">
            <div className="text-center space-y-1.5 pt-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-100 text-orange-700 text-[11px] font-black uppercase">
                <Flag className="w-3 h-3" /> Descoberto / MG
              </span>
              <h2 className="text-2xl font-black text-slate-900">
                Sua planilha na palma da mão
              </h2>
              <p className="text-xs text-slate-500">
                Acesse seus treinos por ritmo (VAN), acompanhe o calendário G10 e registre sua evolução.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="grid grid-cols-2 border-b border-slate-200 text-xs font-black">
                <button
                  onClick={() => setHomeMode('login')}
                  className={`py-3 ${
                    homeMode === 'login'
                      ? 'bg-orange-500 text-white'
                      : 'text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  Já sou aluno
                </button>
                <button
                  onClick={() => setHomeMode('register')}
                  className={`py-3 ${
                    homeMode === 'register'
                      ? 'bg-orange-500 text-white'
                      : 'text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  Quero me cadastrar
                </button>
              </div>

              {homeMode === 'login' ? (
                <form onSubmit={handleStudentLogin} className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Seu nome
                    </label>
                    <select
                      value={loginAthleteId}
                      onChange={(e) => setLoginAthleteId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                      required
                    >
                      <option value="">Selecione seu nome...</option>
                      {approvedAthletes.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nome} ({a.grupo})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1 flex items-center gap-1">
                      <KeyRound className="w-3.5 h-3.5 text-orange-500" /> Senha de 4 dígitos
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={loginPin}
                      onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="Ex: 1234"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm tracking-widest"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black flex items-center justify-center gap-2"
                  >
                    Acessar Meus Treinos <ChevronRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleSelfRegister} className="p-5 space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Nome completo
                    </label>
                    <input
                      type="text"
                      required
                      value={selfRegForm.nome}
                      onChange={(e) => setSelfRegForm({ ...selfRegForm, nome: e.target.value })}
                      placeholder="Ex: Ana Paula Lima"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={selfRegForm.whatsapp}
                      onChange={(e) =>
                        setSelfRegForm({ ...selfRegForm, whatsapp: e.target.value })
                      }
                      placeholder="(32) 99999-9999"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Crie um PIN (4 dígitos)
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
                        placeholder="0000"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm tracking-widest"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Objetivo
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
                        <option>21km</option>
                        <option>Saúde / Qualidade</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-black flex items-center justify-center gap-2"
                  >
                    <UserPlus className="w-4 h-4" /> Enviar Cadastro para Aprovação
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* ================= ÁREA DO ALUNO ================= */}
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
              <div className="flex gap-2">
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
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold ${
                        studentTab === t.id
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {studentTab === 'workouts' && (
              <div className="grid sm:grid-cols-2 gap-4">
                {workouts
                  .filter(
                    (w) => w.grupoAlvo === 'Todos' || w.grupoAlvo === activeStudent.grupo
                  )
                  .map((w) => {
                    const targetSpeed = (activeStudent.vanKmh * w.pctVan) / 100;
                    const isDone = !!completedWorkouts[`${activeStudent.id}_${w.id}`];
                    return (
                      <div
                        key={w.id}
                        className={`bg-white border rounded-2xl p-4 shadow-sm space-y-3 ${
                          isDone ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[11px] font-black uppercase text-orange-600">
                              {w.dia} • {w.tipo}
                            </span>
                            <h3 className="text-base font-black text-slate-900">{w.titulo}</h3>
                          </div>
                          <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                            {formatPace(targetSpeed)}/km
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">{w.descricao}</p>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                          <span className="text-slate-500 font-semibold">
                            Parcial {w.tiroMetros}m:{' '}
                            <strong className="text-slate-800">
                              {formatSplitTime(w.tiroMetros, targetSpeed)}
                            </strong>
                          </span>
                          <button
                            onClick={() => toggleWorkoutDone(w.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black ${
                              isDone
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-900 text-white hover:bg-slate-800'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {isDone ? 'Concluído' : 'Concluir'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}

            {studentTab === 'zones' && (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase text-[10px] font-black">
                    <tr>
                      <th className="p-3">Zona</th>
                      <th className="p-3">% VAN</th>
                      <th className="p-3">Velocidade</th>
                      <th className="p-3">Pace / km</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      { name: 'Regenerativo', pct: 68 },
                      { name: 'Longão / Rodagem', pct: 75 },
                      { name: 'Ritmo Moderado / Tempo', pct: 85 },
                      { name: 'Fartlek / Limiar', pct: 90 },
                      { name: 'Intervalado (VO2)', pct: 98 },
                      { name: 'Tiro Curto (VAN)', pct: 105 }
                    ].map((z) => {
                      const spd = (activeStudent.vanKmh * z.pct) / 100;
                      return (
                        <tr key={z.name}>
                          <td className="p-3 font-bold text-slate-800">{z.name}</td>
                          <td className="p-3 text-slate-500">{z.pct}%</td>
                          <td className="p-3 text-slate-700">{spd.toFixed(1)} km/h</td>
                          <td className="p-3 font-black text-orange-600">
                            {formatPace(spd)}/km
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {studentTab === 'calendar' && (
              <div className="grid sm:grid-cols-2 gap-4">
                {races.map((r) => (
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
            )}
          </div>
        )}

        {/* ================= ÁREA DO PROFESSOR ================= */}
        {view === 'coach' && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'athletes', label: 'Alunos & Grupos', icon: Users },
                { id: 'van', label: 'Avaliar VAN', icon: RefreshCw },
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
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 text-orange-500" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* ABA: ALUNOS & GRUPOS */}
            {coachTab === 'athletes' && (
              <div className="space-y-5">
                {pendingAthletes.length > 0 && (
                  <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-3">
                    <h3 className="text-sm font-black text-amber-900 flex items-center gap-2">
                      <UserCheck className="w-4 h-4" /> Cadastros Pendentes de Aprovação (
                      {pendingAthletes.length})
                    </h3>
                    <div className="space-y-2">
                      {pendingAthletes.map((a) => (
                        <div
                          key={a.id}
                          className="bg-white rounded-xl p-3 border border-amber-200 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-black text-slate-900">{a.nome}</p>
                            <p className="text-xs text-slate-500">
                              {a.whatsapp || 'Sem WhatsApp'} • Objetivo: {a.objetivo || '5km'}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {['Performance', 'Intermediário', 'Iniciante'].map((g) => (
                              <button
                                key={g}
                                onClick={() => handleApproveAthlete(a.id, g)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                              >
                                Aprovar {g}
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
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-600 uppercase text-[10px] font-black">
                      <tr>
                        <th className="p-3">Aluno</th>
                        <th className="p-3">Grupo</th>
                        <th className="p-3">VAN</th>
                        <th className="p-3">PIN</th>
                        <th className="p-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {approvedAthletes.map((a) => (
                        <tr key={a.id}>
                          <td className="p-3 font-bold text-slate-900">{a.nome}</td>
                          <td className="p-3">
                            <select
                              value={a.grupo}
                              onChange={(e) => handleChangeGroup(a.id, e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                            >
                              <option>Performance</option>
                              <option>Intermediário</option>
                              <option>Iniciante</option>
                            </select>
                          </td>
                          <td className="p-3 font-semibold text-slate-700">
                            {a.vanKmh} km/h ({formatPace(a.vanKmh)})
                          </td>
                          <td className="p-3 text-slate-500">{a.pin || '----'}</td>
                          <td className="p-3 text-right">
                            <button
                              onClick={() => handleResetStudentPin(a.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold"
                            >
                              Resetar PIN
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ABA: AVALIAR VAN */}
            {coachTab === 'van' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm max-w-lg space-y-4">
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Award className="w-5 h-5 text-orange-500" /> Predição de VAN
                </h3>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Aluno</label>
                  <select
                    value={vanAthleteId}
                    onChange={(e) => handleSelectVanAthlete(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {approvedAthletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} (Atual: {a.vanKmh} km/h)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Distância do Teste
                    </label>
                    <select
                      value={testDistance}
                      onChange={(e) => setTestDistance(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="1600">1600m (Milha)</option>
                      <option value="3000">3000m (Padrão VAN)</option>
                      <option value="5000">5000m (Prova 5km)</option>
                      <option value="10000">10000m (Prova 10km)</option>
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
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-500">
                      Nova VAN Estimada
                    </p>
                    <p className="text-2xl font-black text-orange-600">
                      {predictedVanKmh} km/h
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold uppercase text-slate-500">Pace VAN</p>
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
              </div>
            )}

            {/* ABA: PRESCRIÇÃO & GRUPOS */}
            {coachTab === 'workouts' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddWorkout}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4"
                >
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    {editingWorkoutId ? (
                      <>
                        <Pencil className="w-4 h-4 text-orange-500" /> Editando Treino
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4 text-orange-500" /> Prescrever Novo Treino
                      </>
                    )}
                  </h3>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Título do treino"
                      value={workoutForm.titulo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, titulo: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <select
                      value={workoutForm.dia}
                      onChange={(e) => setWorkoutForm({ ...workoutForm, dia: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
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
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <select
                      value={workoutForm.tipo}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, tipo: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option>Intervalado</option>
                      <option>Fartlek</option>
                      <option>Longão</option>
                      <option>Rodagem</option>
                      <option>Tempo Run</option>
                    </select>
                    <input
                      type="number"
                      placeholder="% da VAN"
                      value={workoutForm.pctVan}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, pctVan: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="number"
                      placeholder="Distância tiro (m)"
                      value={workoutForm.tiroMetros}
                      onChange={(e) =>
                        setWorkoutForm({ ...workoutForm, tiroMetros: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Descrição detalhada (aquecimento, séries, recuperação...)"
                    value={workoutForm.descricao}
                    onChange={(e) =>
                      setWorkoutForm({ ...workoutForm, descricao: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
                    >
                      {editingWorkoutId ? 'Salvar Alterações' : 'Salvar Treino na Planilha'}
                    </button>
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
                        className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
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
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleEditWorkout(w)}
                          title="Editar treino"
                          className="p-2 text-slate-400 hover:text-orange-600"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteWorkout(w.id)}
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
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4"
                >
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    {editingRaceId ? (
                      <>
                        <Pencil className="w-4 h-4 text-orange-500" /> Editando Prova / Etapa G10
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4 text-orange-500" /> Adicionar Prova / Etapa G10
                      </>
                    )}
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Nome da prova ou etapa"
                      value={raceForm.nome}
                      onChange={(e) => setRaceForm({ ...raceForm, nome: e.target.value })}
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
                      placeholder="Cidade"
                      value={raceForm.cidade}
                      onChange={(e) => setRaceForm({ ...raceForm, cidade: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Distâncias (ex: 5km / 10km)"
                      value={raceForm.distancias}
                      onChange={(e) =>
                        setRaceForm({ ...raceForm, distancias: e.target.value })
                      }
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
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
                    >
                      {editingRaceId ? 'Salvar Alterações' : 'Adicionar ao Calendário'}
                    </button>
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
                        className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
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
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleEditRace(r)}
                          title="Editar prova"
                          className="p-2 text-slate-400 hover:text-orange-600"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteRace(r.id)}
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
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-600">Mês:</label>
                    <input
                      type="month"
                      value={reportMonth}
                      onChange={(e) => setReportMonth(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold"
                    />
                  </div>
                  <button
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                  >
                    <Download className="w-3.5 h-3.5" /> Exportar CSV (Excel)
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-600 uppercase text-[10px] font-black">
                      <tr>
                        <th className="p-3">Aluno</th>
                        <th className="p-3">Grupo</th>
                        <th className="p-3">Execução</th>
                        <th className="p-3">Adesão</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reportRows.map((r) => (
                        <tr key={r.athlete.id}>
                          <td className="p-3 font-bold text-slate-900">{r.athlete.nome}</td>
                          <td className="p-3 text-slate-600">{r.athlete.grupo}</td>
                          <td className="p-3 text-slate-700">
                            {r.done} / {r.available}
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <div className="w-24 h-2 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full bg-orange-500"
                                  style={{ width: `${r.pct}%` }}
                                />
                              </div>
                              <span className="font-black text-slate-800">{r.pct}%</span>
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
