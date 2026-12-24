'use strict';

const $ = selector => document.querySelector(selector);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const overview = $('#overview');
const film = overview.querySelector('video');
const lightbox = $('#lightbox');

const playButton = $('#play-overview');
function playOverview() {
  film.controls = true;
  playButton.hidden = true;
  film.focus({preventScroll: true});
  film.play().catch(() => {
    // The native controls remain available if playback requires another gesture.
  });
}
function showCover() {
  film.controls = false;
  playButton.hidden = false;
}
showCover();
playButton.onclick = playOverview;
film.addEventListener('ended', showCover);
$('#watch').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  overview.scrollIntoView({block: 'center'});
  playOverview();
});

for (const link of document.querySelectorAll('.enlarge')) {
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const image = lightbox.querySelector('img');
    image.src = link.href;
    $('#fullsize').href = link.href;
    image.alt = link.querySelector('img').alt;
    lightbox.showModal();
    lightbox.dispatchEvent(new Event('vieweropen'));
  });
}
lightbox.addEventListener('click', event => {
  if (event.target === lightbox) lightbox.close();
});

function switchSet(attribute, change) {
  const buttons = document.querySelectorAll('[data-' + attribute + ']');
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      buttons.forEach(other => other.setAttribute('aria-pressed', other === button));
      change(button.dataset[attribute]);
    });
  }
}

// A group shares one clock. Load only the currently selected experiment when it comes near the view.
// The optional onTime callback receives that clock on every frame while the clips play.
function createComparison(id, name, onTime) {
  const root = $(id);
  const clips = Array.from(root.querySelectorAll('.pair video, .conditions video'));
  const reference = root.querySelector('#source-example video');
  const leader = clips[0];
  let videos = clips;
  const bar = root.querySelector('.transport');
  bar.innerHTML = '<button class="toggle"><i></i></button>' +
    '<button class="rewind" aria-label="Restart clips">↺</button>' +
    '<input type="range" min="0" max="33.4" step="0.1" value="0"><output></output>';
  const toggle = root.querySelector('.toggle');
  const slider = root.querySelector('input');
  const time = root.querySelector('output');
  let near = false;
  let playing = !reducedMotion;
  let ready = false;
  let dragging = false;
  let pending = null;
  let version = 0;
  let duration = 33.4;
  let frame = 0;

  function showTime(seconds) {
    const clock = value => '0:' + String(Math.floor(value)).padStart(2, '0');
    slider.value = seconds;
    time.textContent = clock(seconds) + ' / ' + clock(duration);
    if (onTime) onTime(seconds);
  }

  function follow() {
    cancelAnimationFrame(frame);
    if (leader.paused) return;
    if (ready && !leader.seeking) onTime(leader.currentTime);
    frame = requestAnimationFrame(follow);
  }

  function seek(t) {
    if (!ready) return;
    for (const video of videos) video.currentTime = t;
    showTime(t);
  }

  function refresh() {
    toggle.querySelector('i').className = playing ? 'pause' : 'triangle';
    toggle.setAttribute('aria-label', (playing ? 'Pause ' : 'Play ') + name);
    if (!ready || !near || !playing || dragging || document.hidden || lightbox.open) {
      videos.forEach(video => video.pause());
      return;
    }
    const current = version;
    Promise.all(videos.map(video => video.play())).catch(error => {
      if (current !== version || error.name === 'AbortError') return;
      playing = false;
      refresh();
    });
  }

  function load() {
    if (!pending) return;
    const {sources, start} = pending;
    const current = version;
    pending = null;
    let loaded = 0;
    function onMetadata() {
      if (current !== version || ++loaded < videos.length) return;
      duration = Math.min(...videos.map(video => video.duration));
      slider.max = duration;
      ready = true;
      seek(start);
      refresh();
    }
    videos.forEach((video, index) => {
      video.muted = true;
      video.loop = true;
      video.onloadedmetadata = null;
      video.onerror = () => {
        if (current !== version) return;
        playing = false;
        refresh();
        time.textContent = 'Clip unavailable';
      };
      if (sources[index] !== video.getAttribute('src')) {
        video.onloadedmetadata = onMetadata;
        video.src = sources[index];
      } else if (video.readyState >= 1) {
        onMetadata();
      } else {
        video.onloadedmetadata = onMetadata;
      }
    });
  }

  leader.addEventListener('timeupdate', () => {
    if (!ready || dragging) return;
    showTime(leader.currentTime);
    if (leader.paused || leader.seeking) return;
    for (const video of videos.slice(1)) {
      if (!video.seeking && Math.abs(leader.currentTime - video.currentTime) > 0.14) {
        video.currentTime = leader.currentTime;
      }
    }
  });
  if (onTime) leader.addEventListener('play', follow);
  toggle.onclick = () => {
    playing = !playing;
    refresh();
  };
  slider.setAttribute('aria-label', name + ' playback time');
  root.querySelector('.rewind').onclick = () => seek(0);
  slider.oninput = () => {
    dragging = true;
    refresh();
    seek(Number(slider.value));
  };
  slider.onchange = slider.onblur = () => {
    if (!dragging) return;
    dragging = false;
    refresh();
  };
  document.addEventListener('visibilitychange', refresh);
  lightbox.addEventListener('vieweropen', refresh);
  lightbox.addEventListener('close', refresh);
  // Start half a screen early, so the clips are ready by the time they scroll into view.
  new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    if (near) load();
    refresh();
  }, {rootMargin: '50% 0px'}).observe(root);

  return (paths, start = 0, source = null) => {
    version++;
    ready = false;
    refresh();
    videos = clips.slice(0, paths.length);
    // The source clip is redundant when evaluating on the training task.
    if (source) videos.push(reference);
    const sources = (source ? [...paths, source] : paths).map(path => 'media/' + path + '.mp4');
    pending = {sources, start};
    showTime(start);
    if (near) load();
  };
}

const returns = {
  sine: {constrained: '834.8 ± 76.7', latent_decoder: '548.4 ± 427.1', unconstrained: '965.9 ± 9.8'},
  straight: {constrained: '947.3 ± 44.8', latent_decoder: '237.0 ± 124.1', unconstrained: '965.9 ± 9.8'}
};
// Corridor geometry in metres, and the second at which its clips open.
const corridors = {
  sine: {halfWidth: 8, center: x => 8 * Math.sin(2 * Math.PI * x / 50), start: 12},
  straight: {halfWidth: 4, center: () => 0, start: 14}
};
const sampleTime = 0.2; // seconds between positions in corridor-paths.js

// Draw one controller's path in metres. Every map shows the same area, so the columns compare directly.
function createMap(figure) {
  const svg = figure.querySelector('.map');
  svg.innerHTML = '<g transform="scale(10 -10)"><path class="corridor"/><path class="edge"/>' +
    '<path class="others"/><path class="route"/><path class="inside"/><path class="outside"/>' +
    '<path class="scale" d="M-33-29.5h10"/><circle class="start" r="1"/><circle class="dog" r="1.9"/></g>' +
    '<text x="-215" y="306">10 m</text>';
  const dog = svg.querySelector('.dog');
  const line = points => 'M' + points.join('L');
  const draw = (name, d) => svg.querySelector('.' + name).setAttribute('d', d);
  let path = [];
  let away = [];

  return {
    show(shape, seed) {
      const {halfWidth, center} = corridors[shape];
      const runs = corridorPaths[shape][figure.dataset.controller];
      const xs = Array.from({length: 87}, (_, i) => i - 36);
      const upper = xs.map(x => [x, center(x) + halfWidth]);
      const lower = xs.map(x => [x, center(x) - halfWidth]);
      path = runs[seed - 1];
      away = path.map(([x, y]) => Math.abs(y - center(x)) > halfWidth);
      draw('corridor', line([...upper, ...[...lower].reverse()]) + 'Z');
      draw('edge', line(upper) + line(lower));
      draw('others', runs.filter(run => run !== path).map(line).join(''));
      draw('route', line(path));
    },
    move(seconds) {
      const last = path.length - 1;
      const at = Math.min(seconds / sampleTime, last);
      const n = Math.floor(at);
      const next = path[Math.min(n + 1, last)];
      const here = path[n].map((value, axis) => value + (next[axis] - value) * (at - n));
      const trail = {inside: '', outside: ''};
      for (let i = 0; i <= n; i++) {
        trail[away[i] ? 'outside' : 'inside'] += line([path[i], i < n ? path[i + 1] : here]);
      }
      draw('inside', trail.inside);
      draw('outside', trail.outside);
      dog.setAttribute('cx', here[0]);
      dog.setAttribute('cy', here[1]);
      dog.classList.toggle('away', away[n]);
    }
  };
}

const controllers = Array.from(document.querySelectorAll('#spatial figure'));
const maps = controllers.map(createMap);
const spatial = createComparison('#spatial', 'corridor comparison', seconds => {
  for (const map of maps) map.move(seconds);
});
let shape = 'sine';
let seed = 2;

function loadCorridor() {
  for (const map of maps) map.show(shape, seed);
  // The unconstrained runs are the same for both corridors, so they share one set of clips.
  const folder = controller => controller === 'unconstrained' ? controller : shape + '/' + controller;
  spatial(controllers.map(figure => `space_constraint/${folder(figure.dataset.controller)}/seed${seed}`), corridors[shape].start);
  for (const figure of controllers) {
    figure.querySelector('.return').innerHTML = 'Mean return <b>' + returns[shape][figure.dataset.controller] + '</b>';
  }
}
switchSet('path', next => { shape = next; loadCorridor(); });
switchSet('seed', next => { seed = +next; loadCorridor(); });
loadCorridor();

const tasks = ['Run','Trot','Walk','Stand'];
const scores = [
  [[891.5,911.2,676.2,942.2],[471.2,972.2,910.2,982.4],[324.9,626.8,985.2,989.2],[274.1,432.5,880.8,999.0]],
  [[322.7,644.5,922.5,947.6],[455.8,931.4,524.5,912.5],[275.9,410.2,941.8,884.8],[198.9,146.6,82.8,980.2]]
];
let method = 0;
let from = tasks.indexOf('Stand');
let to = tasks.indexOf('Walk');
const transfer = createComparison('#task','task comparison');
const cells = [];
tasks.forEach((source,i) => {
  const row = $('#cells').insertRow();
  const label = document.createElement('th');
  label.scope = 'row';
  label.textContent = source;
  row.append(label);
  tasks.forEach((target,j) => {
    const button = document.createElement('button');
    button.onclick = () => selectPair(i,j);
    row.insertCell().append(button);
    cells.push({button,i,j});
  });
});
function showScores() {
  for (const {button,i,j} of cells) {
    const score = scores[method][i][j];
    const label = tasks[i] + ' to ' + tasks[j] + ', return ' + score.toFixed(1);
    button.textContent = score.toFixed(1);
    button.setAttribute('aria-label',label);
    button.setAttribute('aria-pressed',i===from && j===to);
    const high = score >= 700;
    const lightness = high ? 44 - (score - 700) * 0.05 : 97 - score * 0.047;
    button.style.background = i === j ? '#e8e9eb' : 'hsl(204 45% ' + lightness + '%)';
    button.style.color = i !== j && high ? '#fff' : '#112435';
  }
}
function selectPair(i,j) {
  from=i;
  to=j;
  const source = tasks[i].toLowerCase();
  const clip = source + '_to_' + tasks[j].toLowerCase();
  const reference = i === j ? null : `transfer_task/S-TD-MPC/${source}_to_${source}`;
  $('#source-example').hidden = !reference;
  $('#source-name').textContent = tasks[i];
  $('#direction').textContent = tasks[i] + ' → ' + tasks[j];
  $('#scoreOurs').textContent = scores[0][i][j].toFixed(1);
  $('#scoreDecoder').textContent = scores[1][i][j].toFixed(1);
  $('#flip').disabled = i===j;
  showScores();
  transfer(['transfer_task/S-TD-MPC/'+clip, 'transfer_task/Decoder_baseline/'+clip], 3.7, reference);
}
$('#flip').onclick = () => selectPair(to,from);
switchSet('matrix',next => { method = +next; showScores(); });
selectPair(from,to);

const joints = createComparison('#joint','joint comparison');
// Scores list the controllers tested on each task, in the order of their videos.
const jointTasks = {
  neck: {
    goal: 'The dog normally runs with its neck bent to the right. We ask all seven neck joints to stay within ±8° of straight.',
    result: 'The neck straightens, and the return falls by only 18% because running relies little on the neck.',
    scores: {
      unconstrained: {'Return': '891.5'},
      constrained: {'Return': '726.9', 'Mean joint error': '3.92°'}
    },
    chart: 'figures/f14.png',
    height: 558,
    alt: 'Maximum neck deviation over time and the angles of the seven neck joints.',
    caption: 'The largest neck deviation over time (left) and the angle of each joint (right).'
  },
  leg: {
    goal: 'We ask the dog to run with its back-left leg stretched out behind it. Each joint should stay within ±16° of the target pose shown here.',
    result: 'S-TD-MPC keeps the leg near the target, but its return falls by 42% because running relies on the legs. The latent decoder follows the pose more closely, at a much lower return.',
    scores: {
      unconstrained: {'Return': '891.5'},
      constrained: {'Return': '513.0', 'Mean joint error': '7.72°'},
      latent_baseline: {'Return': '303.4', 'Mean joint error': '4.57°'}
    },
    chart: 'figures/f13.png',
    height: 614,
    alt: 'Maximum leg deviation over time and the deviation of each joint from its target.',
    caption: 'The largest leg deviation over time (left) and deviations from the individual joint targets (right).'
  }
};
function setJoint(joint) {
  const task = jointTasks[joint];
  const tested = Object.keys(task.scores);
  $('#joint').classList.toggle('two-columns', tested.length === 2);
  for (const figure of document.querySelectorAll('#joint figure')) {
    const scores = task.scores[figure.dataset.controller];
    figure.hidden = !scores;
    figure.querySelector('.return').innerHTML = Object.entries(scores || {})
      .map(([name, value]) => `<span>${name} <b>${value}</b></span>`).join('');
  }
  $('#jointPose').hidden = joint !== 'leg';
  $('#jointGoal').textContent = task.goal;
  $('#jointResult').textContent = task.result;
  $('#jointCaption').textContent = task.caption;
  const chart = $('#jointChart');
  chart.alt = task.alt;
  chart.height = task.height;
  chart.src = $('#jointPlot').href = task.chart;
  joints(tested.map(controller => `joint_constraint/${joint}/${controller}`));
}
switchSet('joint', setJoint);
setJoint('neck');

$('#copy').onclick = async function() {
  try {
    await navigator.clipboard.writeText($('#bib').textContent);
    this.textContent='Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('#bib'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    this.textContent='Selected';
  }
  setTimeout(()=>this.textContent='Copy BibTeX',2000);
};
