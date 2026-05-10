const fs = require('fs');
const path = require('path');

const dbHtml = path.join(__dirname, '..', 'frontend', 'dashboard.html');
let content = fs.readFileSync(dbHtml, 'utf8');

// Remove HTML charts
content = content.replace(/<article class="card">\s*<h2 class="section-title">Graphiques et analyses<\/h2>[\s\S]*?<\/article>/, '');

// Remove Chart.js script tag
content = content.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js"><\/script>\n?/, '');

// Remove chart init logic
content = content.replace(/const growthChart = new Chart[\s\S]*?options: { responsive: true, maintainAspectRatio: false }\s*}\);\s*/, '');
content = content.replace(/const leaveChart = new Chart[\s\S]*?options: { responsive: true, maintainAspectRatio: false }\s*}\);\s*/, '');
content = content.replace(/const deptChart = new Chart[\s\S]*?options: { responsive: true, maintainAspectRatio: false }\s*}\);\s*/, '');

// Remove chart updates
content = content.replace(/leaveChart\.data\.datasets\[0\]\.data = \[[\s\S]*?\];\s*leaveChart\.update\(\);\s*/, '');
content = content.replace(/deptChart\.data\.labels = [\s\S]*?;\s*deptChart\.update\(\);\s*/, '');

fs.writeFileSync(dbHtml, content, 'utf8');

const attHtml = path.join(__dirname, '..', 'frontend', 'attendance.html');
let attContent = fs.readFileSync(attHtml, 'utf8');
attContent = attContent.replace(/<article class="card chart-card">\s*<h2 class="section-title">Aperçu hebdomadaire de la présence<\/h2>[\s\S]*?<\/article>/, '');
attContent = attContent.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js"><\/script>\n?/, '');
attContent = attContent.replace(/function renderChart\(\) {[\s\S]*?}\s*/, 'function renderChart() {}\n      ');
attContent = attContent.replace(/async function loadWeeklyChart\(\) {[\s\S]*?}\s*/, 'async function loadWeeklyChart() {}\n      ');
fs.writeFileSync(attHtml, attContent, 'utf8');

console.log('Charts removed from dashboard and attendance.');
