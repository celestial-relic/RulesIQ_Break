import React, { useState, useEffect, useMemo } from 'react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  User
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc, 
  orderBy
} from 'firebase/firestore';
import { differenceInMilliseconds, format } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { 
  Clock, 
  Coffee, 
  LogOut, 
  LogIn, 
  History, 
  AlertCircle,
  CheckCircle2,
  Timer
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db } from './firebase';

const IST_TIMEZONE = 'Asia/Kolkata';
const BREAK_LIMIT_MINUTES = 30;
const BREAK_LIMIT_MS = BREAK_LIMIT_MINUTES * 60 * 1000;

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface BreakSession {
  id: string;
  userId: string;
  startTime: string;
  endTime?: string;
  durationMs?: number;
  date: string;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [breaks, setBreaks] = useState<BreakSession[]>([]);
  const [activeBreak, setActiveBreak] = useState<BreakSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  // IST Clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const istTimeStr = useMemo(() => {
    return formatInTimeZone(currentTime, IST_TIMEZONE, 'hh:mm:ss a');
  }, [currentTime]);

  const istDateStr = useMemo(() => {
    return formatInTimeZone(currentTime, IST_TIMEZONE, 'EEEE, do MMMM yyyy');
  }, [currentTime]);

  const todayStr = useMemo(() => {
    return formatInTimeZone(currentTime, IST_TIMEZONE, 'yyyy-MM-dd');
  }, [currentTime]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Firestore Error Handler
  const handleFirestoreError = (error: any, operation: OperationType, path: string) => {
    const errInfo = {
      error: error.message || String(error),
      operationType: operation,
      path,
      authInfo: {
        userId: auth.currentUser?.uid,
        email: auth.currentUser?.email,
      }
    };
    console.error('Firestore Error:', JSON.stringify(errInfo));
    setError(`Permission error: ${error.message}`);
  };

  // Data Listener
  useEffect(() => {
    if (!user) {
      setBreaks([]);
      setActiveBreak(null);
      return;
    }

    const q = query(
      collection(db, 'breaks'),
      where('userId', '==', user.uid),
      where('date', '==', todayStr),
      orderBy('startTime', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const breakData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as BreakSession[];
      
      setBreaks(breakData);
      
      // Check for active break (one without endTime)
      const active = breakData.find(b => !b.endTime);
      setActiveBreak(active || null);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'breaks');
    });

    return () => unsubscribe();
  }, [user, todayStr]);

  const totalBreakMs = useMemo(() => {
    return breaks.reduce((acc, b) => acc + (b.durationMs || 0), 0);
  }, [breaks]);

  const remainingMs = Math.max(0, BREAK_LIMIT_MS - totalBreakMs);
  const progressPercent = Math.min(100, (totalBreakMs / BREAK_LIMIT_MS) * 100);

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      setError(`Login failed: ${err.message}`);
    }
  };

  const handleLogout = () => signOut(auth);

  const toggleBreak = async () => {
    if (!user) return;
    setError(null);

    try {
      if (activeBreak) {
        // End Break
        const endTime = new Date().toISOString();
        const durationMs = differenceInMilliseconds(new Date(endTime), new Date(activeBreak.startTime));
        
        await updateDoc(doc(db, 'breaks', activeBreak.id), {
          endTime,
          durationMs
        });
      } else {
        // Start Break
        if (remainingMs <= 0) {
          setError("You've already used your 30-minute break limit for today!");
          return;
        }

        await addDoc(collection(db, 'breaks'), {
          userId: user.uid,
          startTime: new Date().toISOString(),
          date: todayStr
        });
      }
    } catch (err: any) {
      handleFirestoreError(err, activeBreak ? OperationType.UPDATE : OperationType.CREATE, 'breaks');
    }
  };

  const formatDuration = (ms: number) => {
    const mins = Math.floor(ms / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    return `${mins}m ${secs}s`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
        >
          <Clock className="w-8 h-8 text-emerald-600" />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans selection:bg-emerald-100">
      {/* Header */}
      <header className="bg-white border-b border-neutral-200 px-6 py-4 flex justify-between items-center sticky top-0 z-10">
        <div className="flex items-center gap-2">
          <div className="bg-emerald-600 p-2 rounded-xl">
            <Coffee className="w-5 h-5 text-white" />
          </div>
          <h1 className="font-semibold text-lg tracking-tight">BreakTracker</h1>
        </div>
        
        {user ? (
          <div className="flex items-center gap-4">
            <div className="hidden sm:block text-right">
              <p className="text-sm font-medium">{user.displayName}</p>
              <p className="text-xs text-neutral-500">IST Session</p>
            </div>
            <button 
              onClick={handleLogout}
              className="p-2 hover:bg-neutral-100 rounded-full transition-colors text-neutral-500"
              title="Logout"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <button 
            onClick={handleLogin}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl transition-all font-medium text-sm shadow-sm"
          >
            <LogIn className="w-4 h-4" />
            Sign In
          </button>
        )}
      </header>

      <main className="max-w-2xl mx-auto px-6 py-8 space-y-8">
        {/* Real-time Clock Card */}
        <section className="bg-white rounded-3xl p-8 shadow-sm border border-neutral-200 text-center space-y-2">
          <p className="text-neutral-500 font-medium uppercase tracking-widest text-xs">{istDateStr}</p>
          <h2 className="text-6xl font-bold tracking-tighter text-neutral-900 tabular-nums">
            {istTimeStr}
          </h2>
          <div className="flex items-center justify-center gap-2 text-emerald-600 font-medium text-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            Live IST
          </div>
        </section>

        {!user ? (
          <div className="bg-emerald-50 border border-emerald-100 rounded-3xl p-8 text-center space-y-4">
            <div className="bg-white w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
              <Timer className="w-8 h-8 text-emerald-600" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-semibold">Ready for your break?</h3>
              <p className="text-neutral-600 max-w-sm mx-auto">
                Sign in to track your daily 30-minute break limit and keep a record of your sessions.
              </p>
            </div>
            <button 
              onClick={handleLogin}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-3 rounded-2xl transition-all font-semibold shadow-md inline-flex items-center gap-2"
            >
              Get Started with Google
            </button>
          </div>
        ) : (
          <>
            {/* Progress Card */}
            <section className="bg-white rounded-3xl p-8 shadow-sm border border-neutral-200 space-y-6">
              <div className="flex justify-between items-end">
                <div className="space-y-1">
                  <h3 className="text-neutral-500 font-medium text-sm">Daily Break Limit</h3>
                  <p className="text-3xl font-bold">{formatDuration(totalBreakMs)} <span className="text-neutral-400 text-xl font-normal">/ 30m</span></p>
                </div>
                <div className="text-right space-y-1">
                  <h3 className="text-neutral-500 font-medium text-sm">Remaining</h3>
                  <p className={`text-xl font-bold ${remainingMs < 300000 ? 'text-orange-600' : 'text-emerald-600'}`}>
                    {formatDuration(remainingMs)}
                  </p>
                </div>
              </div>

              <div className="relative h-4 bg-neutral-100 rounded-full overflow-hidden">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${progressPercent}%` }}
                  className={`h-full rounded-full ${
                    progressPercent > 90 ? 'bg-red-500' : 
                    progressPercent > 70 ? 'bg-orange-500' : 
                    'bg-emerald-500'
                  }`}
                />
              </div>

              {progressPercent >= 100 && (
                <div className="flex items-center gap-2 text-red-600 bg-red-50 p-4 rounded-2xl text-sm font-medium">
                  <AlertCircle className="w-5 h-5" />
                  You've reached your 30-minute break limit for today.
                </div>
              )}
            </section>

            {/* Action Button */}
            <div className="flex justify-center">
              <button
                onClick={toggleBreak}
                disabled={!activeBreak && remainingMs <= 0}
                className={`
                  relative group w-full max-w-sm py-6 rounded-3xl font-bold text-xl transition-all shadow-lg active:scale-95
                  ${activeBreak 
                    ? 'bg-orange-600 hover:bg-orange-700 text-white' 
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white disabled:bg-neutral-200 disabled:text-neutral-400 disabled:shadow-none'
                  }
                `}
              >
                <div className="flex items-center justify-center gap-3">
                  {activeBreak ? (
                    <>
                      <motion.div
                        animate={{ scale: [1, 1.1, 1] }}
                        transition={{ duration: 2, repeat: Infinity }}
                      >
                        <History className="w-6 h-6" />
                      </motion.div>
                      End Break
                    </>
                  ) : (
                    <>
                      <Coffee className="w-6 h-6" />
                      Start Break
                    </>
                  )}
                </div>
                
                {activeBreak && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-white text-orange-600 border border-orange-200 px-3 py-1 rounded-full text-xs font-bold shadow-sm">
                    Break in progress...
                  </div>
                )}
              </button>
            </div>

            {error && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-red-50 border border-red-100 text-red-600 p-4 rounded-2xl text-sm flex items-center gap-3"
              >
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                {error}
              </motion.div>
            )}

            {/* History */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-lg flex items-center gap-2">
                  <History className="w-5 h-5 text-neutral-400" />
                  Today's Sessions
                </h3>
                <span className="text-xs font-bold bg-neutral-100 text-neutral-500 px-2 py-1 rounded-md">
                  {breaks.length} Sessions
                </span>
              </div>

              <div className="space-y-3">
                <AnimatePresence mode="popLayout">
                  {breaks.length === 0 ? (
                    <p className="text-center py-8 text-neutral-400 text-sm italic">No breaks recorded yet today.</p>
                  ) : (
                    breaks.map((b) => (
                      <motion.div
                        key={b.id}
                        layout
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="bg-white border border-neutral-200 p-4 rounded-2xl flex items-center justify-between shadow-sm"
                      >
                        <div className="flex items-center gap-4">
                          <div className={`p-2 rounded-xl ${b.endTime ? 'bg-emerald-50 text-emerald-600' : 'bg-orange-50 text-orange-600'}`}>
                            {b.endTime ? <CheckCircle2 className="w-5 h-5" /> : <Timer className="w-5 h-5 animate-pulse" />}
                          </div>
                          <div>
                            <p className="font-bold text-sm">
                              {format(new Date(b.startTime), 'hh:mm a')}
                              {b.endTime && ` — ${format(new Date(b.endTime), 'hh:mm a')}`}
                            </p>
                            <p className="text-xs text-neutral-500">
                              {b.endTime ? `Duration: ${formatDuration(b.durationMs || 0)}` : 'In progress...'}
                            </p>
                          </div>
                        </div>
                      </motion.div>
                    ))
                  )}
                </AnimatePresence>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="max-w-2xl mx-auto px-6 py-12 text-center text-neutral-400 text-xs space-y-4">
        <p>© 2026 BreakTracker • Indian Standard Time (GMT+5:30)</p>
        <div className="flex justify-center gap-6">
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
            <span>Secure Storage</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
            <span>Real-time Sync</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
