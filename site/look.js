/* Your colours, before anything shows on screen. */
try { const [c, m] = localStorage.getItem('look').split(' '); document.documentElement.dataset.color = c; document.documentElement.dataset.mode = m; } catch { /* first visit */ }
