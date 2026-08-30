// app.js
// ------------------- Timer Logic -------------------
const timerDisplay = document.getElementById('timerDisplay');
const progressCircle = document.getElementById('progressCircle');
const taskInput = document.getElementById('taskInput');
const startBtn = document.getElementById('startBtn');
const pauseBtn = document.getElementById('pauseBtn');
const resetBtn = document.getElementById('resetBtn');
const giveUpBtn = document.getElementById('giveUpBtn');
const timerStatus = document.getElementById('timerStatus');

const giveUpModal = document.getElementById('giveUpModal');
const failReasonInput = document.getElementById('failReasonInput');
const cancelGiveUp = document.getElementById('cancelGiveUp');
const confirmGiveUp = document.getElementById('confirmGiveUp');

const DEFAULT_DURATION = 25 * 60; // 25 minutes in seconds
let timeLeft = DEFAULT_DURATION;
let timerInterval = null;
let isRunning = false;
let isPaused = false;
let sessionStartTime = null;
let currentDuration = DEFAULT_DURATION; // used for saving

const CIRCUMFERENCE = 2 * Math.PI * 120; // r=120 from SVG

function updateTimerDisplay() {
    const minutes = Math.floor(timeLeft / 60);
    const seconds = timeLeft % 60;
    timerDisplay.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    
    const offset = CIRCUMFERENCE * (1 - timeLeft / currentDuration);
    progressCircle.style.strokeDashoffset = offset;
}

function startTimer() {
    if (isRunning && !isPaused) return;
    
    if (!taskInput.value.trim()) {
        alert('Введи задачу перед стартом!');
        return;
    }
    
    if (!isPaused) {
        // Fresh start
        sessionStartTime = new Date();
        currentDuration = DEFAULT_DURATION;
        timeLeft = DEFAULT_DURATION;
        updateTimerDisplay();
    }
    
    isRunning = true;
    isPaused = false;
    timerInterval = setInterval(() => {
        if (timeLeft <= 0) {
            clearInterval(timerInterval);
            isRunning = false;
            timerStatus.textContent = 'Успешно!';
            saveSession('success');
            resetTimer();
            return;
        }
        timeLeft--;
        updateTimerDisplay();
    }, 1000);
    
    startBtn.disabled = true;
    pauseBtn.disabled = false;
    giveUpBtn.disabled = false;
    resetBtn.disabled = false;
    timerStatus.textContent = 'В работе...';
}

function pauseTimer() {
    if (!isRunning || isPaused) return;
    clearInterval(timerInterval);
    isPaused = true;
    isRunning = false;
    pauseBtn.disabled = true;
    startBtn.disabled = false;
    startBtn.innerHTML = '<i class="fas fa-play mr-2"></i>Продолжить';
    timerStatus.textContent = 'Пауза';
}

function resetTimer() {
    clearInterval(timerInterval);
    isRunning = false;
    isPaused = false;
    timeLeft = DEFAULT_DURATION;
    currentDuration = DEFAULT_DURATION;
    updateTimerDisplay();
    startBtn.disabled = false;
    startBtn.innerHTML = '<i class="fas fa-play mr-2"></i>Старт';
    pauseBtn.disabled = true;
    giveUpBtn.disabled = true;
    resetBtn.disabled = true;
    timerStatus.textContent = 'Готов к работе';
}

function openGiveUpModal() {
    if (!isRunning && !isPaused) return;
    if (!sessionStartTime) return;
    giveUpModal.classList.remove('hidden');
    giveUpModal.classList.add('flex');
    failReasonInput.value = '';
    failReasonInput.focus();
}

function closeGiveUpModal() {
    giveUpModal.classList.add('hidden');
    giveUpModal.classList.remove('flex');
}

function confirmGiveUpHandler() {
    const reason = failReasonInput.value.trim();
    if (!reason) {
        alert('Напиши причину!');
        return;
    }
    closeGiveUpModal();
    if (timerInterval) clearInterval(timerInterval);
    saveSession('failed', reason);
    resetTimer();
}

// Event listeners
startBtn.addEventListener('click', startTimer);
pauseBtn.addEventListener('click', pauseTimer);
resetBtn.addEventListener('click', resetTimer);
giveUpBtn.addEventListener('click', openGiveUpModal);
cancelGiveUp.addEventListener('click', closeGiveUpModal);
confirmGiveUp.addEventListener('click', confirmGiveUpHandler);

// ------------------- API Functions -------------------
const API_BASE = 'http://localhost:8000';

async function saveSession(status, failReason = null) {
    if (!taskInput.value.trim()) return;
    const duration = currentDuration - timeLeft; // elapsed seconds
    const payload = {
        task: taskInput.value.trim(),
        duration_seconds: duration,
        status: status,
        fail_reason: failReason,
    };
    
    try {
        const res = await fetch(`${API_BASE}/sessions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error('Failed to save session');
        loadSessionsAndStats();
    } catch (err) {
        console.error('Save error:', err);
        alert('Ошибка сохранения сессии');
    }
}

async function loadSessionsAndStats() {
    try {
        const [sessionsRes, statsRes] = await Promise.all([
            fetch(`${API_BASE}/sessions`),
            fetch(`${API_BASE}/stats`)
        ]);
        const sessions = await sessionsRes.json();
        const stats = await statsRes.json();
        renderSessionsTable(sessions);
        updateStats(stats);
        updateCharts(stats);
    } catch (err) {
        console.error('Load error:', err);
    }
}

function renderSessionsTable(sessions) {
    const tbody = document.getElementById('sessionsTableBody');
    tbody.innerHTML = '';
    sessions.forEach(s => {
        const row = document.createElement('tr');
        row.className = 'border-b border-slate-700 hover:bg-slate-700/50';
        
        const date = new Date(s.start_time);
        const dateStr = date.toLocaleString('ru-RU');
        const minutes = Math.floor(s.duration_seconds / 60);
        const seconds = s.duration_seconds % 60;
        const durationStr = `${minutes}:${seconds.toString().padStart(2, '0')}`;
        
        const statusBadge = s.status === 'success'
            ? '<span class="text-green-400"><i class="fas fa-check-circle mr-1"></i>Успех</span>'
            : '<span class="text-red-400"><i class="fas fa-times-circle mr-1"></i>Провал</span>';
        
        row.innerHTML = `
            <td class="py-2">${escapeHtml(s.task)}</td>
            <td class="py-2">${dateStr}</td>
            <td class="py-2">${durationStr}</td>
            <td class="py-2">${statusBadge}</td>
            <td class="py-2 text-gray-400">${s.fail_reason ? escapeHtml(s.fail_reason) : '—'}</td>
        `;
        tbody.appendChild(row);
    });
}

function updateStats(stats) {
    document.getElementById('totalSessions').textContent = stats.total_sessions;
    document.getElementById('successCount').textContent = stats.success_count;
    document.getElementById('failedCount').textContent = stats.failed_count;
    document.getElementById('successRate').textContent = Math.round(stats.success_rate * 100) + '%';
}

// ------------------- Charts -------------------
let pieChart, barChart;

function initCharts() {
    const pieCtx = document.getElementById('pieChart').getContext('2d');
    pieChart = new Chart(pieCtx, {
        type: 'doughnut',
        data: {
            labels: ['Успех', 'Провал'],
            datasets: [{
                data: [0, 0],
                backgroundColor: ['#10b981', '#ef4444'],
                borderWidth: 0,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: '#e2e8f0' }
                }
            }
        }
    });

    const barCtx = document.getElementById('barChart').getContext('2d');
    barChart = new Chart(barCtx, {
        type: 'bar',
        data: {
            labels: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
            datasets: [{
                label: 'Сессий',
                data: [0,0,0,0,0,0,0],
                backgroundColor: '#6366f1',
                borderRadius: 8,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { stepSize: 1, color: '#94a3b8' },
                    grid: { color: '#334155' }
                },
                x: {
                    ticks: { color: '#94a3b8' },
                    grid: { display: false }
                }
            }
        }
    });
}

function updateCharts(stats) {
    if (!pieChart || !barChart) return;
    
    pieChart.data.datasets[0].data = [stats.success_count, stats.failed_count];
    pieChart.update();
    
    barChart.data.datasets[0].data = stats.day_of_week_counts;
    barChart.update();
}

// ------------------- AI Report -------------------
const apiKeyInput = document.getElementById('apiKeyInput');
const generateReportBtn = document.getElementById('generateReportBtn');
const aiReportOutput = document.getElementById('aiReportOutput');

generateReportBtn.addEventListener('click', async () => {
    const apiKey = apiKeyInput.value.trim();
    aiReportOutput.textContent = 'Генерация отчета...';
    try {
        const res = await fetch(`${API_BASE}/ai-report`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ api_key: apiKey || null }),
        });
        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.detail || 'Ошибка');
        }
        aiReportOutput.textContent = data.report;
    } catch (err) {
        aiReportOutput.textContent = `Ошибка: ${err.message}. Возможно, нужен API ключ.`;
    }
});

// ------------------- Helpers -------------------
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ------------------- Init -------------------
document.addEventListener('DOMContentLoaded', () => {
    resetTimer();
    initCharts();
    loadSessionsAndStats();
});