"use client";

import { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import './reminders.css';

const STORAGE_KEY = 'mantip_standalone_reminders_v1';
const VIEW_MODE_KEY = 'mantip_reminders_view_mode';

const PRESET_TASKS = [
  { id: 'quotation', label: 'ใบเสนอราคา', icon: 'fa-file-invoice' },
  { id: 'tax_invoice', label: 'ใบกำกับภาษี', icon: 'fa-file-invoice-dollar' },
  { id: 'order', label: 'สั่งของ', icon: 'fa-cart-shopping' },
  { id: 'receipt', label: 'ใบเสร็จรับเงิน', icon: 'fa-receipt' },
  { id: 'billing', label: 'ใบวางบิล', icon: 'fa-file-lines' },
  { id: 'delivery', label: 'ใบส่งของ', icon: 'fa-truck-fast' },
  { id: 'wht', label: 'หัก ณ ที่จ่าย (50 ทวิ)', icon: 'fa-stamp' },
];

function getLocalDateStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatThaiDate(dateStr) {
  if (!dateStr) return 'ไม่ระบุวัน';
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const today = getLocalDateStr(0);
  const tomorrow = getLocalDateStr(1);
  const yesterday = getLocalDateStr(-1);
  if (dateStr === today) return 'วันนี้';
  if (dateStr === tomorrow) return 'พรุ่งนี้';
  if (dateStr === yesterday) return 'เมื่อวาน';
  return date.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  });
}

function getDateStatus(dateStr, done) {
  if (done) return 'done';
  if (!dateStr) return 'none';
  const today = getLocalDateStr(0);
  if (dateStr < today) return 'overdue';
  if (dateStr === today) return 'today';
  return 'upcoming';
}

function makeId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function StandaloneRemindersApp() {
  const [projects, setProjects] = useState([]);
  const [hydrated, setHydrated] = useState(false);

  // Navigation & Filters
  const [activeTab, setActiveTab] = useState('schedule'); // 'schedule' | 'projects' | 'completed'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'overdue' | 'today' | 'upcoming'
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Responsive View Mode ('mobile' | 'ipad' | 'desktop')
  const [screenWidth, setScreenWidth] = useState(0);
  const [preferredMode, setPreferredMode] = useState(null); // null = auto by screen width

  const autoMode =
    screenWidth >= 1100 ? 'desktop' : screenWidth >= 680 ? 'ipad' : 'mobile';

  const activeViewMode =
    screenWidth < 680 ? 'mobile' : preferredMode || autoMode;

  const viewportModeClass =
    activeViewMode === 'desktop'
      ? 'is-desktop'
      : activeViewMode === 'ipad'
      ? 'is-ipad'
      : '';

  // Notification permission state
  const [notifEnabled, setNotifEnabled] = useState(false);

  // Modal: Create New Project
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectNote, setNewProjectNote] = useState('');
  const [defaultDueDate, setDefaultDueDate] = useState(getLocalDateStr(0));
  const [draftItems, setDraftItems] = useState([]);
  const [customDraftText, setCustomDraftText] = useState('');

  // Modal: Add Task to Existing Project
  const [addTaskTargetProject, setAddTaskTargetProject] = useState(null);
  const [addTaskTitle, setAddTaskTitle] = useState('');
  const [addTaskDate, setAddTaskDate] = useState(getLocalDateStr(0));
  const [addTaskTime, setAddTaskTime] = useState('09:00');
  const [addTaskNote, setAddTaskNote] = useState('');

  // Modal: Edit Existing Task
  const [editingTask, setEditingTask] = useState(null); // { projectId, item }
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editNote, setEditNote] = useState('');

  // Modal: Backup / Info
  const [showBackupModal, setShowBackupModal] = useState(false);
  const fileInputRef = useRef(null);

  // Load from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setProjects(parsed);
      }
    } catch (err) {
      console.error('Failed to load reminders:', err);
    }
    setHydrated(true);

    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotifEnabled(Notification.permission === 'granted');
    }

    if (typeof window !== 'undefined') {
      const savedMode = localStorage.getItem(VIEW_MODE_KEY);
      if (savedMode === 'mobile' || savedMode === 'ipad' || savedMode === 'desktop') {
        setPreferredMode(savedMode);
      }
      const updateWidth = () => setScreenWidth(window.innerWidth);
      updateWidth();
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
  }, []);

  const selectViewMode = (mode) => {
    setPreferredMode(mode);
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  };

  // Persist to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch (err) {
      console.error('Failed to save reminders:', err);
    }
  }, [projects, hydrated]);

  // Flatten all tasks for schedule view & counters
  const allTasks = useMemo(() => {
    const list = [];
    for (const proj of projects) {
      for (const item of proj.items || []) {
        list.push({
          ...item,
          projectId: proj.id,
          projectName: proj.name,
          status: getDateStatus(item.dueDate, item.done),
        });
      }
    }
    return list;
  }, [projects]);

  const pendingTasks = useMemo(() => allTasks.filter((t) => !t.done), [allTasks]);
  const completedTasks = useMemo(
    () =>
      allTasks
        .filter((t) => t.done)
        .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')),
    [allTasks]
  );

  const counts = useMemo(() => {
    let overdue = 0;
    let today = 0;
    let upcoming = 0;
    for (const t of pendingTasks) {
      if (t.status === 'overdue') overdue++;
      else if (t.status === 'today') today++;
      else if (t.status === 'upcoming') upcoming++;
    }
    return { overdue, today, upcoming, all: pendingTasks.length };
  }, [pendingTasks]);

  // Check browser notifications for due tasks
  const handleToggleNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      alert('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน');
      return;
    }
    if (Notification.permission === 'granted') {
      new Notification('แจ้งเตือนงานเอกสาร', {
        body:
          counts.overdue + counts.today > 0
            ? `คุณมีงานเลยกำหนด ${counts.overdue} รายการ และครบกำหนดวันนี้ ${counts.today} รายการ`
            : 'เปิดการแจ้งเตือนเรียบร้อยแล้ว — ไม่มีงานค้างวันนี้',
      });
      setNotifEnabled(true);
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setNotifEnabled(true);
      new Notification('เปิดการแจ้งเตือนแล้ว', {
        body: 'ระบบจะช่วยเตือนรายการเอกสารที่ครบกำหนดให้คุณ',
      });
    } else {
      alert('ไม่ได้รับอนุญาตให้แจ้งเตือน สามารถเปิดได้ในการตั้งค่าเบราว์เซอร์');
    }
  };

  // Search matching helper
  const q = searchQuery.trim().toLowerCase();

  // Filtered tasks for Schedule tab
  const filteredScheduleTasks = useMemo(() => {
    return pendingTasks
      .filter((t) => {
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (q) {
          const hit =
            t.title.toLowerCase().includes(q) ||
            t.projectName.toLowerCase().includes(q) ||
            (t.note || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = a.dueDate || '9999-99-99';
        const db = b.dueDate || '9999-99-99';
        if (da !== db) return da.localeCompare(db);
        return (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59');
      });
  }, [pendingTasks, statusFilter, q]);

  // Group schedule tasks into sections
  const groupedSchedule = useMemo(() => {
    const tomorrow = getLocalDateStr(1);
    const groups = {
      overdue: [],
      today: [],
      tomorrow: [],
      upcoming: [],
      none: [],
    };
    for (const t of filteredScheduleTasks) {
      if (t.status === 'overdue') groups.overdue.push(t);
      else if (t.status === 'today') groups.today.push(t);
      else if (t.dueDate === tomorrow) groups.tomorrow.push(t);
      else if (t.status === 'upcoming') groups.upcoming.push(t);
      else groups.none.push(t);
    }
    return groups;
  }, [filteredScheduleTasks]);

  // Filtered projects for Projects tab
  const filteredProjects = useMemo(() => {
    let list = projects;
    if (selectedProjectId) {
      list = list.filter((p) => p.id === selectedProjectId);
    }
    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.note || '').toLowerCase().includes(q) ||
        (p.items || []).some((i) => i.title.toLowerCase().includes(q))
    );
  }, [projects, q, selectedProjectId]);

  // --- Actions ---
  const openNewProjectModal = () => {
    const today = getLocalDateStr(0);
    setNewProjectName('');
    setNewProjectNote('');
    setDefaultDueDate(today);
    setDraftItems([]);
    setCustomDraftText('');
    setShowNewProjectModal(true);
  };

  const togglePresetInDraft = (preset) => {
    const exists = draftItems.find((d) => d.title === preset.label);
    if (exists) {
      setDraftItems(draftItems.filter((d) => d.title !== preset.label));
    } else {
      setDraftItems([
        ...draftItems,
        {
          tempId: makeId('draft'),
          title: preset.label,
          dueDate: defaultDueDate,
          dueTime: '09:00',
        },
      ]);
    }
  };

  const addCustomDraftItem = () => {
    const text = customDraftText.trim();
    if (!text) return;
    setDraftItems([
      ...draftItems,
      {
        tempId: makeId('draft'),
        title: text,
        dueDate: defaultDueDate,
        dueTime: '09:00',
      },
    ]);
    setCustomDraftText('');
  };

  const updateDraftItem = (tempId, field, value) => {
    setDraftItems((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, [field]: value } : d))
    );
  };

  const removeDraftItem = (tempId) => {
    setDraftItems((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const applyDefaultDateToAllDrafts = (dateStr) => {
    setDefaultDueDate(dateStr);
    setDraftItems((prev) => prev.map((d) => ({ ...d, dueDate: dateStr })));
  };

  const handleSaveNewProject = () => {
    const name = newProjectName.trim();
    if (!name) return;

    // If user typed something in custom input but forgot to tap "+", include it automatically
    const finalDrafts = [...draftItems];
    if (customDraftText.trim()) {
      finalDrafts.push({
        tempId: makeId('draft'),
        title: customDraftText.trim(),
        dueDate: defaultDueDate,
        dueTime: '09:00',
      });
    }

    const newProj = {
      id: makeId('proj'),
      name,
      note: newProjectNote.trim(),
      createdAt: new Date().toISOString(),
      items: finalDrafts.map((d) => ({
        id: makeId('task'),
        title: d.title,
        dueDate: d.dueDate || '',
        dueTime: d.dueTime || '',
        note: '',
        done: false,
        createdAt: new Date().toISOString(),
      })),
    };

    setProjects((prev) => [newProj, ...prev]);
    setShowNewProjectModal(false);
    setActiveTab('projects');
  };

  const toggleTaskDone = (projectId, taskId) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          items: p.items.map((item) =>
            item.id === taskId
              ? {
                  ...item,
                  done: !item.done,
                  completedAt: !item.done ? new Date().toISOString() : null,
                }
              : item
          ),
        };
      })
    );
  };

  const deleteTask = (projectId, taskId) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          items: p.items.filter((i) => i.id !== taskId),
        };
      })
    );
  };

  const deleteProject = (projectId, projectName) => {
    if (!confirm(`ลบโปรเจค "${projectName}" และรายการทั้งหมดในนี้ใช่ไหม?`)) return;
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
  };

  // Add Task to Existing Project
  const openAddTaskModal = (project) => {
    setAddTaskTargetProject(project);
    setAddTaskTitle('');
    setAddTaskDate(getLocalDateStr(0));
    setAddTaskTime('09:00');
    setAddTaskNote('');
  };

  const handleSaveAddedTask = () => {
    const title = addTaskTitle.trim();
    if (!title || !addTaskTargetProject) return;
    const newItem = {
      id: makeId('task'),
      title,
      dueDate: addTaskDate || '',
      dueTime: addTaskTime || '',
      note: addTaskNote.trim(),
      done: false,
      createdAt: new Date().toISOString(),
    };
    setProjects((prev) =>
      prev.map((p) =>
        p.id === addTaskTargetProject.id
          ? { ...p, items: [...p.items, newItem] }
          : p
      )
    );
    setAddTaskTargetProject(null);
  };

  // Edit Existing Task
  const openEditTaskModal = (projectId, item) => {
    setEditingTask({ projectId, item });
    setEditTitle(item.title);
    setEditDate(item.dueDate || '');
    setEditTime(item.dueTime || '');
    setEditNote(item.note || '');
  };

  const handleSaveEditTask = () => {
    if (!editingTask || !editTitle.trim()) return;
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== editingTask.projectId) return p;
        return {
          ...p,
          items: p.items.map((i) =>
            i.id === editingTask.item.id
              ? {
                  ...i,
                  title: editTitle.trim(),
                  dueDate: editDate,
                  dueTime: editTime,
                  note: editNote.trim(),
                }
              : i
          ),
        };
      })
    );
    setEditingTask(null);
  };

  const clearCompletedTasks = () => {
    if (!confirm('ล้างรายการที่ทำเสร็จแล้วทั้งหมดใช่ไหม?')) return;
    setProjects((prev) =>
      prev.map((p) => ({
        ...p,
        items: p.items.filter((i) => !i.done),
      }))
    );
  };

  // Export / Import Backup
  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(projects, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reminders-backup-${getLocalDateStr(0)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) throw new Error('Invalid format');
        setProjects(parsed);
        setShowBackupModal(false);
        alert('นำเข้าข้อมูลเรียบร้อยแล้ว');
      } catch {
        alert('ไฟล์ไม่ถูกต้อง กรุณาเลือกไฟล์สำรองข้อมูล (.json)');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const todayHeaderLabel = new Date().toLocaleDateString('th-TH', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const renderTaskRow = (task, showProjectBadge = false) => {
    const status = getDateStatus(task.dueDate, task.done);
    return (
      <div
        key={task.id}
        className={`rem-task-item ${showProjectBadge ? 'standalone' : ''} ${status}`}
      >
        <button
          type="button"
          className={`rem-check-btn ${task.done ? 'checked' : ''}`}
          onClick={() => toggleTaskDone(task.projectId, task.id)}
          aria-label="ทำเครื่องหมายเสร็จสิ้น"
        >
          <i className="fa-solid fa-check"></i>
        </button>

        <div
          className="rem-task-content"
          onClick={() => openEditTaskModal(task.projectId, task)}
          style={{ cursor: 'pointer' }}
        >
          <div className="rem-task-title-row">
            <span className="rem-task-title">{task.title}</span>
          </div>
          {task.note && (
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
              {task.note}
            </div>
          )}
          <div className="rem-task-meta">
            {showProjectBadge && (
              <span className="rem-chip project">
                <i className="fa-solid fa-folder"></i> {task.projectName}
              </span>
            )}
            <span className={`rem-chip date ${status}`}>
              <i className="fa-regular fa-bell"></i>
              {formatThaiDate(task.dueDate)}
              {task.dueTime ? ` • ${task.dueTime}` : ''}
            </span>
          </div>
        </div>

        <div className="rem-task-actions">
          <button
            type="button"
            className="rem-task-action-btn"
            onClick={() => openEditTaskModal(task.projectId, task)}
            title="แก้ไข"
          >
            <i className="fa-regular fa-pen-to-square"></i>
          </button>
          <button
            type="button"
            className="rem-task-action-btn del"
            onClick={() => deleteTask(task.projectId, task.id)}
            title="ลบรายการ"
          >
            <i className="fa-regular fa-trash-can"></i>
          </button>
        </div>
      </div>
    );
  };

  const desktopViewTitle = useMemo(() => {
    if (activeTab === 'completed') return 'รายการที่ทำเสร็จแล้ว';
    if (activeTab === 'projects') {
      if (selectedProjectId) {
        const found = projects.find((p) => p.id === selectedProjectId);
        return found ? `โปรเจค: ${found.name}` : 'แยกตามโปรเจค';
      }
      return 'แยกตามโปรเจคทั้งหมด';
    }
    if (statusFilter === 'overdue') return 'งานที่เลยกำหนด';
    if (statusFilter === 'today') return 'งานที่ครบกำหนดวันนี้';
    if (statusFilter === 'upcoming') return 'งานที่กำลังจะถึง';
    return 'กำหนดการแจ้งเตือนทั้งหมด';
  }, [activeTab, statusFilter, selectedProjectId, projects]);

  return (
    <div className={`rem-viewport ${viewportModeClass}`}>
      <div className="rem-shell">
        {/* DESKTOP & IPAD SIDEBAR */}
        <aside className="rem-desk-sidebar">
          <div className="rem-brand">
            <div className="rem-brand-icon">
              <i className="fa-solid fa-bell"></i>
            </div>
            <div>
              <h1>เตือนงานเอกสาร</h1>
              <p>{activeViewMode === 'ipad' ? 'โหมด iPad' : 'โหมดคอมพิวเตอร์'}</p>
            </div>
          </div>

          <button
            type="button"
            className="rem-desk-new-btn"
            onClick={openNewProjectModal}
          >
            <i className="fa-solid fa-plus"></i> สร้างโปรเจคเตือนงาน
          </button>

          <div className="rem-search-wrap">
            <i className="fa-solid fa-magnifying-glass"></i>
            <input
              type="text"
              className="rem-search-input"
              placeholder="ค้นหาโปรเจค / เอกสาร..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="rem-search-clear"
                onClick={() => setSearchQuery('')}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            )}
          </div>

          <div className="rem-desk-nav-group">
            <div className="rem-desk-nav-label">กำหนดการ</div>
            <button
              type="button"
              className={`rem-desk-nav-item ${
                activeTab === 'schedule' && statusFilter === 'all' ? 'active' : ''
              }`}
              onClick={() => {
                setActiveTab('schedule');
                setStatusFilter('all');
                setSelectedProjectId(null);
              }}
            >
              <span className="rem-desk-nav-left">
                <i className="fa-regular fa-calendar-check"></i>
                <span>งานค้างทั้งหมด</span>
              </span>
              <span className="rem-desk-badge">{counts.all}</span>
            </button>

            <button
              type="button"
              className={`rem-desk-nav-item ${
                activeTab === 'schedule' && statusFilter === 'overdue' ? 'active' : ''
              }`}
              onClick={() => {
                setActiveTab('schedule');
                setStatusFilter('overdue');
                setSelectedProjectId(null);
              }}
            >
              <span className="rem-desk-nav-left">
                <i className="fa-solid fa-circle-exclamation" style={{ color: '#fb7185' }}></i>
                <span>เลยกำหนด</span>
              </span>
              <span className={`rem-desk-badge ${counts.overdue > 0 ? 'overdue' : ''}`}>
                {counts.overdue}
              </span>
            </button>

            <button
              type="button"
              className={`rem-desk-nav-item ${
                activeTab === 'schedule' && statusFilter === 'today' ? 'active' : ''
              }`}
              onClick={() => {
                setActiveTab('schedule');
                setStatusFilter('today');
                setSelectedProjectId(null);
              }}
            >
              <span className="rem-desk-nav-left">
                <i className="fa-solid fa-sun" style={{ color: '#fbbf24' }}></i>
                <span>วันนี้</span>
              </span>
              <span className={`rem-desk-badge ${counts.today > 0 ? 'today' : ''}`}>
                {counts.today}
              </span>
            </button>

            <button
              type="button"
              className={`rem-desk-nav-item ${
                activeTab === 'schedule' && statusFilter === 'upcoming' ? 'active' : ''
              }`}
              onClick={() => {
                setActiveTab('schedule');
                setStatusFilter('upcoming');
                setSelectedProjectId(null);
              }}
            >
              <span className="rem-desk-nav-left">
                <i className="fa-regular fa-calendar-days" style={{ color: '#60a5fa' }}></i>
                <span>กำลังจะถึง</span>
              </span>
              <span className="rem-desk-badge">{counts.upcoming}</span>
            </button>

            <button
              type="button"
              className={`rem-desk-nav-item ${activeTab === 'completed' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('completed');
                setSelectedProjectId(null);
              }}
            >
              <span className="rem-desk-nav-left">
                <i className="fa-regular fa-circle-check" style={{ color: '#34d399' }}></i>
                <span>เสร็จแล้ว</span>
              </span>
              <span className="rem-desk-badge">{completedTasks.length}</span>
            </button>
          </div>

          <div className="rem-desk-nav-group">
            <div className="rem-desk-nav-label">โปรเจค ({projects.length})</div>
            <button
              type="button"
              className={`rem-desk-nav-item ${
                activeTab === 'projects' && !selectedProjectId ? 'active' : ''
              }`}
              onClick={() => {
                setActiveTab('projects');
                setSelectedProjectId(null);
              }}
            >
              <span className="rem-desk-nav-left">
                <i className="fa-solid fa-layer-group"></i>
                <span>ดูทุกโปรเจค</span>
              </span>
              <span className="rem-desk-badge">{projects.length}</span>
            </button>

            {projects.map((p) => {
              const remain = p.items.filter((i) => !i.done).length;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`rem-desk-nav-item ${
                    activeTab === 'projects' && selectedProjectId === p.id ? 'active' : ''
                  }`}
                  onClick={() => {
                    setActiveTab('projects');
                    setSelectedProjectId(p.id);
                  }}
                >
                  <span className="rem-desk-nav-left">
                    <i className="fa-regular fa-folder" style={{ color: '#a5b4fc' }}></i>
                    <span>{p.name}</span>
                  </span>
                  <span className="rem-desk-badge">{remain}</span>
                </button>
              );
            })}
          </div>

          <div className="rem-desk-sidebar-footer">
            <button
              type="button"
              className="rem-desk-nav-item"
              onClick={handleToggleNotifications}
            >
              <span className="rem-desk-nav-left">
                <i className={notifEnabled ? 'fa-solid fa-bell' : 'fa-regular fa-bell'}></i>
                <span>{notifEnabled ? 'แจ้งเตือนเปิดอยู่' : 'เปิดแจ้งเตือน'}</span>
              </span>
            </button>
            <button
              type="button"
              className="rem-desk-nav-item"
              onClick={() => setShowBackupModal(true)}
            >
              <span className="rem-desk-nav-left">
                <i className="fa-solid fa-cloud-arrow-down"></i>
                <span>สำรอง / นำเข้าข้อมูล</span>
              </span>
            </button>
            <Link href="/" className="rem-desk-nav-item" style={{ textDecoration: 'none' }}>
              <span className="rem-desk-nav-left">
                <i className="fa-solid fa-arrow-right-from-bracket"></i>
                <span>กลับระบบ ERP หลัก</span>
              </span>
            </Link>
          </div>
        </aside>

        {/* MAIN COLUMN */}
        <div className="rem-main-column">
          {/* DESKTOP TOPBAR */}
          <div className="rem-desk-topbar">
            <div className="rem-desk-topbar-title">
              <h2>{desktopViewTitle}</h2>
              <p>{todayHeaderLabel}</p>
            </div>
            <div className="rem-desk-topbar-actions">
              {activeTab === 'projects' && selectedProjectId && (
                <button
                  type="button"
                  className="rem-mode-btn"
                  onClick={() => setSelectedProjectId(null)}
                >
                  <i className="fa-solid fa-border-all"></i> ดูทุกโปรเจค
                </button>
              )}
              <div className="rem-mode-switcher" role="group" aria-label="เลือกโหมดหน้าจอ">
                <button
                  type="button"
                  className={`rem-mode-seg ${activeViewMode === 'mobile' ? 'active' : ''}`}
                  onClick={() => selectViewMode('mobile')}
                  title="โหมดมือถือ"
                >
                  <i className="fa-solid fa-mobile-screen-button"></i> มือถือ
                </button>
                <button
                  type="button"
                  className={`rem-mode-seg ${activeViewMode === 'ipad' ? 'active' : ''}`}
                  onClick={() => selectViewMode('ipad')}
                  title="โหมด iPad"
                >
                  <i className="fa-solid fa-tablet-screen-button"></i> iPad
                </button>
                <button
                  type="button"
                  className={`rem-mode-seg ${activeViewMode === 'desktop' ? 'active' : ''}`}
                  onClick={() => selectViewMode('desktop')}
                  title="โหมดคอมพิวเตอร์"
                >
                  <i className="fa-solid fa-desktop"></i> คอม
                </button>
              </div>
              <button
                type="button"
                className="rem-btn-primary"
                style={{ flex: 'none', padding: '9px 16px', fontSize: '13px' }}
                onClick={openNewProjectModal}
              >
                <i className="fa-solid fa-plus" style={{ marginRight: '6px' }}></i>
                เพิ่มโปรเจคใหม่
              </button>
            </div>
          </div>

          {/* Top Mobile App Header */}
          <header className="rem-header">
            <div className="rem-header-top">
              <div className="rem-brand">
                <div className="rem-brand-icon">
                  <i className="fa-solid fa-bell"></i>
                </div>
                <div>
                  <h1>เตือนงานเอกสาร</h1>
                  <p>{todayHeaderLabel}</p>
                </div>
              </div>

              <div className="rem-header-actions">
                {screenWidth >= 680 && (
                  <div className="rem-mode-switcher dark" role="group" aria-label="เลือกโหมดหน้าจอ">
                    <button
                      type="button"
                      className={`rem-mode-seg ${activeViewMode === 'mobile' ? 'active' : ''}`}
                      onClick={() => selectViewMode('mobile')}
                      title="โหมดมือถือ"
                    >
                      <i className="fa-solid fa-mobile-screen-button"></i>
                    </button>
                    <button
                      type="button"
                      className={`rem-mode-seg ${activeViewMode === 'ipad' ? 'active' : ''}`}
                      onClick={() => selectViewMode('ipad')}
                      title="โหมด iPad"
                    >
                      <i className="fa-solid fa-tablet-screen-button"></i>
                    </button>
                    <button
                      type="button"
                      className={`rem-mode-seg ${activeViewMode === 'desktop' ? 'active' : ''}`}
                      onClick={() => selectViewMode('desktop')}
                      title="โหมดคอมพิวเตอร์"
                    >
                      <i className="fa-solid fa-desktop"></i>
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className={`rem-icon-btn ${notifEnabled ? 'active' : ''}`}
                  onClick={handleToggleNotifications}
                  title="เปิด/ทดสอบการแจ้งเตือน"
                >
                  <i className={notifEnabled ? 'fa-solid fa-bell' : 'fa-regular fa-bell'}></i>
                </button>
                <button
                  type="button"
                  className="rem-icon-btn"
                  onClick={() => setShowBackupModal(true)}
                  title="สำรอง/นำเข้าข้อมูล"
                >
                  <i className="fa-solid fa-cloud-arrow-down"></i>
                </button>
                <Link href="/" className="rem-icon-btn" title="กลับระบบ ERP หลัก">
                  <i className="fa-solid fa-arrow-right-from-bracket"></i>
                </Link>
              </div>
            </div>

            <div className="rem-search-wrap">
              <i className="fa-solid fa-magnifying-glass"></i>
              <input
                type="text"
                className="rem-search-input"
                placeholder="ค้นหาชื่อโปรเจค หรือรายการเอกสาร..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="rem-search-clear"
                  onClick={() => setSearchQuery('')}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>
          </header>

        {/* Main Content */}
        <main className="rem-body">
          {/* Due Alert Banner */}
          {(counts.overdue > 0 || counts.today > 0) && activeTab !== 'completed' && (
            <div
              className={`rem-alert-banner ${counts.overdue === 0 ? 'today-only' : ''}`}
              onClick={() => {
                setActiveTab('schedule');
                setStatusFilter(counts.overdue > 0 ? 'overdue' : 'today');
              }}
              style={{ cursor: 'pointer' }}
            >
              <i
                className={
                  counts.overdue > 0
                    ? 'fa-solid fa-triangle-exclamation'
                    : 'fa-solid fa-bell-concierge'
                }
              ></i>
              <div>
                {counts.overdue > 0 && (
                  <div>
                    <strong>เลยกำหนด {counts.overdue} รายการ</strong> — ควรรีบดำเนินการ
                  </div>
                )}
                {counts.today > 0 && (
                  <div>
                    <strong>ครบกำหนดวันนี้ {counts.today} รายการ</strong>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4 Summary Tiles */}
          {activeTab !== 'completed' && (
            <div className="rem-summary-grid">
              <button
                type="button"
                className={`rem-stat-tile overdue ${
                  activeTab === 'schedule' && statusFilter === 'overdue' ? 'active' : ''
                }`}
                onClick={() => {
                  setActiveTab('schedule');
                  setStatusFilter(statusFilter === 'overdue' ? 'all' : 'overdue');
                }}
              >
                <span className="rem-stat-num">{counts.overdue}</span>
                <span className="rem-stat-label">เลยกำหนด</span>
              </button>

              <button
                type="button"
                className={`rem-stat-tile today ${
                  activeTab === 'schedule' && statusFilter === 'today' ? 'active' : ''
                }`}
                onClick={() => {
                  setActiveTab('schedule');
                  setStatusFilter(statusFilter === 'today' ? 'all' : 'today');
                }}
              >
                <span className="rem-stat-num">{counts.today}</span>
                <span className="rem-stat-label">วันนี้</span>
              </button>

              <button
                type="button"
                className={`rem-stat-tile upcoming ${
                  activeTab === 'schedule' && statusFilter === 'upcoming' ? 'active' : ''
                }`}
                onClick={() => {
                  setActiveTab('schedule');
                  setStatusFilter(statusFilter === 'upcoming' ? 'all' : 'upcoming');
                }}
              >
                <span className="rem-stat-num">{counts.upcoming}</span>
                <span className="rem-stat-label">กำลังจะถึง</span>
              </button>

              <button
                type="button"
                className={`rem-stat-tile ${
                  activeTab === 'schedule' && statusFilter === 'all' ? 'active' : ''
                }`}
                onClick={() => {
                  setActiveTab('schedule');
                  setStatusFilter('all');
                }}
              >
                <span className="rem-stat-num">{counts.all}</span>
                <span className="rem-stat-label">ค้างทั้งหมด</span>
              </button>
            </div>
          )}

          {/* TAB 1: SCHEDULE VIEW */}
          {activeTab === 'schedule' && (
            <>
              {filteredScheduleTasks.length === 0 ? (
                <div className="rem-empty">
                  <i className="fa-regular fa-calendar-check"></i>
                  <h3>ยังไม่มีรายการแจ้งเตือน</h3>
                  <p>กดปุ่ม + ด้านล่างเพื่อเพิ่มโปรเจคและรายการเอกสารที่ต้องทำ</p>
                </div>
              ) : (
                <>
                  {groupedSchedule.overdue.length > 0 && (
                    <section>
                      <div className="rem-section-head">
                        <span className="rem-section-title overdue">
                          <i className="fa-solid fa-circle-exclamation"></i> เลยกำหนด
                        </span>
                        <span className="rem-section-count">
                          {groupedSchedule.overdue.length}
                        </span>
                      </div>
                      <div className="rem-task-list">
                        {groupedSchedule.overdue.map((t) => renderTaskRow(t, true))}
                      </div>
                    </section>
                  )}

                  {groupedSchedule.today.length > 0 && (
                    <section>
                      <div className="rem-section-head">
                        <span className="rem-section-title today">
                          <i className="fa-solid fa-sun"></i> วันนี้
                        </span>
                        <span className="rem-section-count">
                          {groupedSchedule.today.length}
                        </span>
                      </div>
                      <div className="rem-task-list">
                        {groupedSchedule.today.map((t) => renderTaskRow(t, true))}
                      </div>
                    </section>
                  )}

                  {groupedSchedule.tomorrow.length > 0 && (
                    <section>
                      <div className="rem-section-head">
                        <span className="rem-section-title">
                          <i className="fa-regular fa-calendar"></i> พรุ่งนี้
                        </span>
                        <span className="rem-section-count">
                          {groupedSchedule.tomorrow.length}
                        </span>
                      </div>
                      <div className="rem-task-list">
                        {groupedSchedule.tomorrow.map((t) => renderTaskRow(t, true))}
                      </div>
                    </section>
                  )}

                  {groupedSchedule.upcoming.length > 0 && (
                    <section>
                      <div className="rem-section-head">
                        <span className="rem-section-title">
                          <i className="fa-regular fa-calendar-days"></i> กำลังจะถึง
                        </span>
                        <span className="rem-section-count">
                          {groupedSchedule.upcoming.length}
                        </span>
                      </div>
                      <div className="rem-task-list">
                        {groupedSchedule.upcoming.map((t) => renderTaskRow(t, true))}
                      </div>
                    </section>
                  )}

                  {groupedSchedule.none.length > 0 && (
                    <section>
                      <div className="rem-section-head">
                        <span className="rem-section-title">
                          <i className="fa-regular fa-note-sticky"></i> ยังไม่ระบุวัน
                        </span>
                        <span className="rem-section-count">
                          {groupedSchedule.none.length}
                        </span>
                      </div>
                      <div className="rem-task-list">
                        {groupedSchedule.none.map((t) => renderTaskRow(t, true))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB 2: PROJECTS VIEW */}
          {activeTab === 'projects' && (
            <>
              {filteredProjects.length === 0 ? (
                <div className="rem-empty">
                  <i className="fa-regular fa-folder-open"></i>
                  <h3>ยังไม่มีโปรเจคที่บันทึกไว้</h3>
                  <p>กดปุ่ม + เพื่อสร้างโปรเจคและเลือกเอกสารที่ต้องทำ</p>
                </div>
              ) : (
                <div className="rem-projects-grid">
                {filteredProjects.map((proj) => {
                  const total = proj.items.length;
                  const doneCount = proj.items.filter((i) => i.done).length;
                  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

                  return (
                    <div key={proj.id} className="rem-project-card">
                      <div className="rem-project-top">
                        <div className="rem-project-title-wrap">
                          <div className="rem-project-name">{proj.name}</div>
                          {proj.note && <div className="rem-project-note">{proj.note}</div>}
                        </div>
                        <div className="rem-project-actions">
                          <button
                            type="button"
                            className="rem-mini-btn danger"
                            onClick={() => deleteProject(proj.id, proj.name)}
                            title="ลบโปรเจค"
                          >
                            <i className="fa-regular fa-trash-can"></i>
                          </button>
                        </div>
                      </div>

                      <div className="rem-progress-row">
                        <div className="rem-progress-track">
                          <div
                            className="rem-progress-fill"
                            style={{ width: `${pct}%` }}
                          ></div>
                        </div>
                        <span className="rem-progress-text">
                          เสร็จ {doneCount}/{total}
                        </span>
                      </div>

                      <div className="rem-task-list">
                        {proj.items.length === 0 ? (
                          <div
                            style={{
                              fontSize: '13px',
                              color: '#94a3b8',
                              textAlign: 'center',
                              padding: '8px 0',
                            }}
                          >
                            ยังไม่มีรายการในโปรเจคนี้
                          </div>
                        ) : (
                          proj.items.map((item) =>
                            renderTaskRow(
                              {
                                ...item,
                                projectId: proj.id,
                                projectName: proj.name,
                              },
                              false
                            )
                          )
                        )}
                      </div>

                      <button
                        type="button"
                        className="rem-add-inline-btn"
                        onClick={() => openAddTaskModal(proj)}
                      >
                        <i className="fa-solid fa-plus"></i> เพิ่มรายการในโปรเจคนี้
                      </button>
                    </div>
                  );
                })}
                </div>
              )}
            </>
          )}

          {/* TAB 3: COMPLETED VIEW */}
          {activeTab === 'completed' && (
            <>
              <div className="rem-section-head">
                <span className="rem-section-title">
                  <i className="fa-solid fa-circle-check" style={{ color: '#10b981' }}></i>{' '}
                  รายการที่ทำเสร็จแล้ว ({completedTasks.length})
                </span>
                {completedTasks.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCompletedTasks}
                    style={{
                      border: 'none',
                      background: 'none',
                      color: '#e11d48',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    ล้างทั้งหมด
                  </button>
                )}
              </div>

              {completedTasks.length === 0 ? (
                <div className="rem-empty">
                  <i className="fa-regular fa-circle-check"></i>
                  <h3>ยังไม่มีรายการที่ทำเสร็จ</h3>
                  <p>เมื่อติ๊กถูกงานที่เสร็จแล้ว รายการจะมาเก็บไว้ที่นี่</p>
                </div>
              ) : (
                <div className="rem-task-list">
                  {completedTasks.map((t) => renderTaskRow(t, true))}
                </div>
              )}
            </>
          )}
        </main>
        </div>

        {/* Floating Action Button */}
        <button
          type="button"
          className="rem-fab"
          onClick={openNewProjectModal}
          aria-label="เพิ่มโปรเจคเตือนงานใหม่"
        >
          <i className="fa-solid fa-plus"></i>
        </button>

        {/* Bottom Navigation */}
        <nav className="rem-bottom-nav">
          <button
            type="button"
            className={`rem-nav-tab ${activeTab === 'schedule' ? 'active' : ''}`}
            onClick={() => setActiveTab('schedule')}
          >
            <i className="fa-regular fa-calendar-check"></i>
            <span>กำหนดการ</span>
          </button>
          <button
            type="button"
            className={`rem-nav-tab ${activeTab === 'projects' ? 'active' : ''}`}
            onClick={() => setActiveTab('projects')}
          >
            <i className="fa-regular fa-folder-open"></i>
            <span>ตามโปรเจค</span>
          </button>
          <button
            type="button"
            className={`rem-nav-tab ${activeTab === 'completed' ? 'active' : ''}`}
            onClick={() => setActiveTab('completed')}
          >
            <i className="fa-regular fa-circle-check"></i>
            <span>เสร็จแล้ว</span>
          </button>
        </nav>

        {/* MODAL 1: NEW PROJECT REMINDER */}
        {showNewProjectModal && (
          <div
            className="rem-sheet-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowNewProjectModal(false);
            }}
          >
            <div className="rem-sheet">
              <div className="rem-sheet-handle"></div>
              <div className="rem-sheet-header">
                <h2>สร้างรายการเตือนงานใหม่</h2>
                <button
                  type="button"
                  className="rem-mini-btn"
                  onClick={() => setShowNewProjectModal(false)}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="rem-sheet-body">
                <div className="rem-field">
                  <label className="rem-label">ชื่อโปรเจค / ชื่องาน *</label>
                  <input
                    type="text"
                    className="rem-input"
                    placeholder="เช่น งานติดตั้งระบบ บจก. ABC"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    autoFocus
                  />
                </div>

                <div className="rem-field">
                  <label className="rem-label">หมายเหตุ (ไม่บังคับ)</label>
                  <input
                    type="text"
                    className="rem-input"
                    placeholder="เช่น ชื่อผู้ติดต่อ หรือรายละเอียดสั้นๆ"
                    value={newProjectNote}
                    onChange={(e) => setNewProjectNote(e.target.value)}
                  />
                </div>

                <div className="rem-field">
                  <label className="rem-label">วันที่เตือนเริ่มต้น (ปรับแยกแต่ละข้อได้)</label>
                  <div className="rem-quick-dates">
                    {[
                      { label: 'วันนี้', offset: 0 },
                      { label: 'พรุ่งนี้', offset: 1 },
                      { label: '+3 วัน', offset: 3 },
                      { label: '+7 วัน', offset: 7 },
                    ].map((opt) => {
                      const d = getLocalDateStr(opt.offset);
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          className={`rem-date-pill ${defaultDueDate === d ? 'active' : ''}`}
                          onClick={() => applyDefaultDateToAllDrafts(d)}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="date"
                    className="rem-input"
                    value={defaultDueDate}
                    onChange={(e) => applyDefaultDateToAllDrafts(e.target.value)}
                  />
                </div>

                <div className="rem-field">
                  <label className="rem-label">เลือกรายการที่ต้องทำ (แตะเพื่อเลือก)</label>
                  <div className="rem-preset-grid">
                    {PRESET_TASKS.map((preset) => {
                      const selected = draftItems.some((d) => d.title === preset.label);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          className={`rem-preset-chip ${selected ? 'selected' : ''}`}
                          onClick={() => togglePresetInDraft(preset)}
                        >
                          <i
                            className={`fa-solid ${selected ? 'fa-check' : preset.icon}`}
                          ></i>
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rem-field">
                  <label className="rem-label">เพิ่มเอกสาร / รายการอื่นๆ เอง</label>
                  <div className="rem-custom-row">
                    <input
                      type="text"
                      className="rem-input"
                      placeholder="เช่น ส่งแบบตรวจรับ, นัดส่งของ..."
                      value={customDraftText}
                      onChange={(e) => setCustomDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomDraftItem();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="rem-btn-secondary"
                      onClick={addCustomDraftItem}
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      + เพิ่ม
                    </button>
                  </div>
                </div>

                {draftItems.length > 0 && (
                  <div className="rem-field">
                    <label className="rem-label">
                      ตั้งวันและเวลาเตือนแต่ละรายการ ({draftItems.length} รายการ)
                    </label>
                    <div className="rem-draft-list">
                      {draftItems.map((item) => (
                        <div key={item.tempId} className="rem-draft-item">
                          <div className="rem-draft-top">
                            <span className="rem-draft-name">{item.title}</span>
                            <button
                              type="button"
                              className="rem-task-action-btn del"
                              onClick={() => removeDraftItem(item.tempId)}
                            >
                              <i className="fa-solid fa-xmark"></i>
                            </button>
                          </div>
                          <div className="rem-draft-date-row">
                            <input
                              type="date"
                              className="rem-input-sm"
                              value={item.dueDate}
                              onChange={(e) =>
                                updateDraftItem(item.tempId, 'dueDate', e.target.value)
                              }
                            />
                            <input
                              type="time"
                              className="rem-input-sm"
                              value={item.dueTime}
                              onChange={(e) =>
                                updateDraftItem(item.tempId, 'dueTime', e.target.value)
                              }
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="rem-sheet-footer">
                <button
                  type="button"
                  className="rem-btn-secondary"
                  onClick={() => setShowNewProjectModal(false)}
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  className="rem-btn-primary"
                  disabled={!newProjectName.trim()}
                  onClick={handleSaveNewProject}
                >
                  บันทึกโปรเจค ({draftItems.length + (customDraftText.trim() ? 1 : 0)} รายการ)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 2: ADD TASK TO EXISTING PROJECT */}
        {addTaskTargetProject && (
          <div
            className="rem-sheet-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setAddTaskTargetProject(null);
            }}
          >
            <div className="rem-sheet">
              <div className="rem-sheet-handle"></div>
              <div className="rem-sheet-header">
                <h2>เพิ่มรายการ: {addTaskTargetProject.name}</h2>
                <button
                  type="button"
                  className="rem-mini-btn"
                  onClick={() => setAddTaskTargetProject(null)}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="rem-sheet-body">
                <div className="rem-field">
                  <label className="rem-label">เลือกด่วนจากรายการมาตรฐาน</label>
                  <div className="rem-preset-grid">
                    {PRESET_TASKS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`rem-preset-chip ${
                          addTaskTitle === preset.label ? 'selected' : ''
                        }`}
                        onClick={() => setAddTaskTitle(preset.label)}
                      >
                        <i className={`fa-solid ${preset.icon}`}></i>
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rem-field">
                  <label className="rem-label">ชื่อรายการ / เอกสาร *</label>
                  <input
                    type="text"
                    className="rem-input"
                    placeholder="พิมพ์รายการที่ต้องทำ..."
                    value={addTaskTitle}
                    onChange={(e) => setAddTaskTitle(e.target.value)}
                  />
                </div>

                <div className="rem-field">
                  <label className="rem-label">วันที่และเวลาแจ้งเตือน</label>
                  <div className="rem-quick-dates">
                    {[
                      { label: 'วันนี้', offset: 0 },
                      { label: 'พรุ่งนี้', offset: 1 },
                      { label: '+3 วัน', offset: 3 },
                      { label: '+7 วัน', offset: 7 },
                    ].map((opt) => {
                      const d = getLocalDateStr(opt.offset);
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          className={`rem-date-pill ${addTaskDate === d ? 'active' : ''}`}
                          onClick={() => setAddTaskDate(d)}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="rem-draft-date-row">
                    <input
                      type="date"
                      className="rem-input"
                      value={addTaskDate}
                      onChange={(e) => setAddTaskDate(e.target.value)}
                    />
                    <input
                      type="time"
                      className="rem-input"
                      value={addTaskTime}
                      onChange={(e) => setAddTaskTime(e.target.value)}
                    />
                  </div>
                </div>

                <div className="rem-field">
                  <label className="rem-label">บันทึกเพิ่มเติม (ไม่บังคับ)</label>
                  <input
                    type="text"
                    className="rem-input"
                    placeholder="เช่น ส่งเมลให้ฝ่ายบัญชีลูกค้า"
                    value={addTaskNote}
                    onChange={(e) => setAddTaskNote(e.target.value)}
                  />
                </div>
              </div>

              <div className="rem-sheet-footer">
                <button
                  type="button"
                  className="rem-btn-secondary"
                  onClick={() => setAddTaskTargetProject(null)}
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  className="rem-btn-primary"
                  disabled={!addTaskTitle.trim()}
                  onClick={handleSaveAddedTask}
                >
                  เพิ่มรายการ
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 3: EDIT TASK */}
        {editingTask && (
          <div
            className="rem-sheet-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setEditingTask(null);
            }}
          >
            <div className="rem-sheet">
              <div className="rem-sheet-handle"></div>
              <div className="rem-sheet-header">
                <h2>แก้ไขรายการ</h2>
                <button
                  type="button"
                  className="rem-mini-btn"
                  onClick={() => setEditingTask(null)}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="rem-sheet-body">
                <div className="rem-field">
                  <label className="rem-label">ชื่อรายการ *</label>
                  <input
                    type="text"
                    className="rem-input"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                  />
                </div>

                <div className="rem-field">
                  <label className="rem-label">วันที่และเวลาแจ้งเตือน</label>
                  <div className="rem-quick-dates">
                    {[
                      { label: 'วันนี้', offset: 0 },
                      { label: 'พรุ่งนี้', offset: 1 },
                      { label: '+3 วัน', offset: 3 },
                      { label: '+7 วัน', offset: 7 },
                    ].map((opt) => {
                      const d = getLocalDateStr(opt.offset);
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          className={`rem-date-pill ${editDate === d ? 'active' : ''}`}
                          onClick={() => setEditDate(d)}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="rem-draft-date-row">
                    <input
                      type="date"
                      className="rem-input"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                    />
                    <input
                      type="time"
                      className="rem-input"
                      value={editTime}
                      onChange={(e) => setEditTime(e.target.value)}
                    />
                  </div>
                </div>

                <div className="rem-field">
                  <label className="rem-label">บันทึกเพิ่มเติม</label>
                  <input
                    type="text"
                    className="rem-input"
                    placeholder="รายละเอียดเพิ่มเติม..."
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                  />
                </div>
              </div>

              <div className="rem-sheet-footer">
                <button
                  type="button"
                  className="rem-btn-secondary"
                  onClick={() => setEditingTask(null)}
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  className="rem-btn-primary"
                  disabled={!editTitle.trim()}
                  onClick={handleSaveEditTask}
                >
                  บันทึกการแก้ไข
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 4: BACKUP / RESTORE */}
        {showBackupModal && (
          <div
            className="rem-sheet-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowBackupModal(false);
            }}
          >
            <div className="rem-sheet">
              <div className="rem-sheet-handle"></div>
              <div className="rem-sheet-header">
                <h2>สำรองและกู้คืนข้อมูล</h2>
                <button
                  type="button"
                  className="rem-mini-btn"
                  onClick={() => setShowBackupModal(false)}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <div className="rem-sheet-body">
                <p style={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                  แอพเตือนงานนี้เก็บข้อมูลแยกต่างหากไว้ในเครื่องของคุณ ไม่ปนกับฐานข้อมูล ERP หลัก
                  คุณสามารถสำรองไฟล์เก็บไว้หรือย้ายไปเปิดบนโทรศัพท์อีกเครื่องได้
                </p>
                <button
                  type="button"
                  className="rem-btn-primary"
                  onClick={handleExportBackup}
                >
                  <i className="fa-solid fa-download" style={{ marginRight: '8px' }}></i>
                  ดาวน์โหลดไฟล์สำรอง (.json)
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={handleImportBackup}
                />
                <button
                  type="button"
                  className="rem-btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <i className="fa-solid fa-upload" style={{ marginRight: '8px' }}></i>
                  นำเข้าไฟล์สำรอง (.json)
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
