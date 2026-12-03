// Post-Match Workshop Team Insights Exporter (.md & .csv)

function triggerFileDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(val) {
  let s = String(val ?? '');
  // Neutralize spreadsheet formula injection (CSV/Excel/Sheets)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escapeMdCell(val) {
  return String(val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

export function exportMatchInsightsMarkdown({ matchInsights, podium = [], allPlayers = [], roomPin = '' }) {
  const insights = matchInsights || {};
  const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const lines = [
    `# A11y Arcade — Workshop Team Insights Report`,
    '',
    `- **Generated**: ${timestamp}`,
    `- **Room PIN**: ${escapeMdCell(insights.roomPin || roomPin || 'N/A')}`,
    `- **Game Mode**: ${escapeMdCell(insights.gameMode || 'CLASSIC')}`,
    `- **Certification Track**: ${escapeMdCell(String(insights.certTrack || 'all').toUpperCase())}`,
    `- **Rounds Completed**: ${insights.totalRounds ?? 0}`,
    `- **Overall Squad Accuracy**: ${insights.overallAccuracyPct ?? 0}%`,
    ''
  ];

  const roster = allPlayers.length > 0 ? allPlayers : podium;
  if (roster.length > 0) {
    lines.push('## Final Squad Standings', '', '| Rank | Cadet | Score |', '| --- | --- | --- |');
    roster.forEach((p, idx) => {
      const safeName = escapeMdCell(`${p.nickname || 'Cadet'}${p.isBot ? ' (AI)' : ''}`);
      lines.push(`| #${p.rank || idx + 1} | ${safeName} | ${p.score ?? p.chips ?? 0} |`);
    });
    lines.push('');
  }

  const domains = insights.domainBreakdown || [];
  if (domains.length > 0) {
    lines.push('## Accuracy by IAAP Domain', '', '| Domain | Correct / Total | Accuracy |', '| --- | --- | --- |');
    domains.forEach((d) => {
      lines.push(`| ${escapeMdCell(d.domainName)} | ${d.correct}/${d.total} | ${d.accuracyPct}% |`);
    });
    lines.push('');
  }

  const missed = insights.topMissed || [];
  if (missed.length > 0) {
    lines.push('## Top Missed Concepts (Recommended Workshop Debrief)', '');
    missed.forEach((m, idx) => {
      lines.push(`${idx + 1}. **${escapeMdCell(m.domainName)}** (${m.accuracyPct}% squad accuracy — ${m.correctCount}/${m.totalCount} right)`);
      lines.push(`   - Question: ${escapeMdCell(m.question)}`);
      if (m.cpaccRef) lines.push(`   - BoK Reference: ${escapeMdCell(m.cpaccRef)}`);
    });
    lines.push('');
  }

  const pinSafe = (insights.roomPin || roomPin || 'session').replace(/[^A-Za-z0-9_-]/g, '');
  triggerFileDownload(`a11y-arcade-insights-${pinSafe}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
}

export function exportMatchInsightsCsv({ matchInsights, podium = [], allPlayers = [], roomPin = '' }) {
  const insights = matchInsights || {};
  const rows = [
    ['Section', 'Label', 'Detail', 'Correct', 'Total', 'AccuracyPct']
  ];

  (insights.domainBreakdown || []).forEach((d) => {
    rows.push(['Domain', d.domainName, '', d.correct, d.total, `${d.accuracyPct}%`]);
  });

  (insights.topMissed || []).forEach((m) => {
    rows.push(['MissedQuestion', m.domainName, m.question, m.correctCount, m.totalCount, `${m.accuracyPct}%`]);
  });

  const roster = allPlayers.length > 0 ? allPlayers : podium;
  roster.forEach((p, idx) => {
    rows.push(['Standing', `#${p.rank || idx + 1} ${p.nickname}`, p.isBot ? 'AI Cadet' : 'Human', p.score ?? p.chips ?? 0, '', '']);
  });

  const csv = rows.map(r => r.map(escapeCsvCell).join(',')).join('\n');
  const pinSafe = (insights.roomPin || roomPin || 'session').replace(/[^A-Za-z0-9_-]/g, '');
  triggerFileDownload(`a11y-arcade-insights-${pinSafe}.csv`, csv, 'text/csv;charset=utf-8');
}
