// =====================================================================
// Missing-referent word learning, modeled on Trueswell et al. (2013),
// "Propose but verify", Experiment 1.
// LING 2700 final project
//
// Trueswell-style learning phase:
//   N nonce words, each heard on several learning instances, with several
//   pictures per trial. Each trial: "Oh look! A ___!" and the participant
//   clicks the picture they think the word means. No feedback. Instances are
//   presented in blocks; every word appears once per block.
//   (Trueswell's Exp. 1 = 12 words, 5 instances, 5 pictures: ?level=hard)
//
// Our addition: the target picture is OMITTED on one instance.
//   control       - target present on every instance
//   missing_early - target missing on the first instance
//   missing_late  - target missing on the last instance
//   Words split evenly across the 3 conditions; ?list=0/1/2 rotates which words.
//
// Then a test: each word once, target + other pictures.
// =====================================================================

// ----- Settings -----
// Difficulty presets. With a plain link, a dropdown screen lets you pick one.
// For participants, put it in the link instead (no dropdown shown):
//   ?level=easy  ?level=medium  ?level=hard   (add &list=0, 1 or 2)
// Or set numbers directly: ?words=9&pictures=4&instances=5
const PRESETS = {
  easy:   { words: 6,  pictures: 3, instances: 5 },
  medium: { words: 9,  pictures: 4, instances: 5 },
  hard:   { words: 12, pictures: 5, instances: 5 }   // = Trueswell et al. 2013
};

const ALL_WORDS = ['mipen', 'dax', 'blicket', 'toma', 'zorp', 'fendle',
                   'kiv', 'nefa', 'pilk', 'gazzer', 'tulver', 'wug'];
const CONDITIONS = ['control', 'missing_early', 'missing_late'];

// Paste your DataPipe experiment ID here once you have one.
// Leave it empty while testing: the data then downloads as a CSV at the end.
const DATAPIPE_ID = 'ul9mTdvDE4jR';

// ----- The 12 objects: animal emoji -----
// Animals that look clearly different from each other.
const ANIMALS = ['🐘', '🐶', '🐸', '🦒', '🐧', '🦉',
                 '🐢', '🐰', '🦊', '🐷', '🐙', '🦓'];

function objectHTML(id) {
  return `<span style="display:flex; align-items:center; justify-content:center;
                       width:120px; height:120px; font-size:100px; line-height:1;">${ANIMALS[id]}</span>`;
}

// =====================================================================
// Build and run the experiment with the chosen settings
// =====================================================================
function runExperiment({ level, nWords, nPictures, nInstances, listChoice }) {
  const N_WORDS = nWords, N_PICTURES = nPictures, N_INSTANCES = nInstances;
  const WORDS = ALL_WORDS.slice(0, N_WORDS);
  const PER_CONDITION = N_WORDS / 3;

  // ----- Start jsPsych -----
  const participantId = Math.random().toString(36).slice(2, 12);

  const jsPsych = initJsPsych({
    show_progress_bar: true,
    extensions: DATAPIPE_ID
      ? [{ type: jsPsychExtensionPipe,
           params: { experiment_id: DATAPIPE_ID, filename: () => `${participantId}.csv` } }]
      : [],
    on_finish: () => {
      if (!DATAPIPE_ID) jsPsych.data.get().localSave('csv', `data_${participantId}.csv`);
    }
  });

  const list = listChoice !== null ? listChoice % 3 : Math.floor(Math.random() * 3);
  jsPsych.data.addProperties({
    participant: participantId, list: list, level: level,
    n_words: N_WORDS, n_pictures: N_PICTURES, n_instances: N_INSTANCES
  });

  // ----- Random word -> object pairing for this participant -----
  const ALL = [...Array(WORDS.length).keys()];
  const objOrder = jsPsych.randomization.shuffle(ALL);
  const targetOf = w => objOrder[w];
  // Words are split into 3 equal groups; the list rotates which group gets which condition.
  const conditionOf = w => CONDITIONS[(Math.floor(w / PER_CONDITION) + list) % 3];

  function sampleFoils(target, n) {
    return jsPsych.randomization.sampleWithoutReplacement(ALL.filter(o => o !== target), n);
  }

  // ----- One trial: the sentence plus clickable pictures -----
  function makeTrial(w, pics, info) {
    const sentence = info.phase === 'learning'
      ? `Oh look! A <span class="word">${WORDS[w]}</span>!`
      : `Which one is the <span class="word">${WORDS[w]}</span>?`;
    return {
      type: jsPsychHtmlButtonResponse,
      stimulus: `<p class="frame">${sentence}</p>`,
      prompt: info.phase === 'learning' ? '<p>Click the object the word refers to.</p>' : '',
      choices: pics.map(objectHTML),
      button_html: choice => `<button class="pic-btn">${choice}</button>`,
      post_trial_gap: 400,
      data: { ...info, word: WORDS[w], pictures: pics.join(';') },
      on_finish: d => {
        d.chosen = pics[d.response];
        d.correct = d.chosen === info.target;
      }
    };
  }

  // ----- Learning phase: one block per instance, each word once per block (as in Trueswell) -----
  const learningTrials = [];
  let lastWord = null;
  for (let inst = 1; inst <= N_INSTANCES; inst++) {
    let order;
    do {
      order = jsPsych.randomization.shuffle(ALL.slice());
    } while (order[0] === lastWord);   // no word twice in a row across blocks
    lastWord = order[order.length - 1];

    for (const w of order) {
      const condition = conditionOf(w);
      const target = targetOf(w);
      const omitted = (condition === 'missing_early' && inst === 1) ||
                      (condition === 'missing_late' && inst === N_INSTANCES);
      const pics = omitted
        ? sampleFoils(target, N_PICTURES)
        : [target, ...sampleFoils(target, N_PICTURES - 1)];
      learningTrials.push(makeTrial(w, jsPsych.randomization.shuffle(pics), {
        phase: 'learning', instance: inst, condition: condition,
        target: target, target_present: !omitted
      }));
    }
  }

  // ----- Test phase: each word once, target always present -----
  const testTrials = jsPsych.randomization.shuffle(ALL.slice()).map(w => {
    const target = targetOf(w);
    const pics = jsPsych.randomization.shuffle([target, ...sampleFoils(target, N_PICTURES - 1)]);
    return makeTrial(w, pics, {
      phase: 'test', instance: null, condition: conditionOf(w),
      target: target, target_present: true
    });
  });

  // ----- Instruction screens -----
  const screen = (html, button) => ({
    type: jsPsychHtmlButtonResponse,
    stimulus: `<div class="instructions">${html}</div>`,
    choices: [button],
    data: { phase: 'instructions' }
  });

  const welcome = screen(
    `<h2>Word Learning Study</h2>
     <p>You will learn words from a made-up language.</p>
     <p>On each screen you will see a sentence with a new word and ${N_PICTURES} objects.
     Click the object you think the word refers to. You will not be told whether
     you are right, so at first you will have to guess. Each word comes back
     several times.</p>
     <p>It takes about 5-10 minutes. Please do it in one sitting, without notes.</p>`,
    'Start');

  const testIntro = screen(
    `<h2>Test</h2>
     <p>Now we will check which words you learned. For each word, click the
     object it means. Take your best guess if you are unsure.</p>`,
    'Begin test');

  const goodbye = screen(
    `<h2>Thank you!</h2><p>Click Finish to submit your responses.</p>`,
    'Finish');

  jsPsych.run([welcome, ...learningTrials, testIntro, ...testTrials, goodbye]);
}

// =====================================================================
// Settings: from the link, or from the dropdown screen
// =====================================================================
function checkSettings(nWords, nPictures, nInstances) {
  if (nWords % 3 !== 0 || nWords < 3 || nWords > ALL_WORDS.length)
    return `words must be 3, 6, 9 or 12 (got ${nWords})`;
  if (nPictures < 2 || nPictures >= nWords)
    return `pictures must be at least 2 and less than the number of words (got ${nPictures})`;
  if (nInstances < 2)
    return `instances must be at least 2 (got ${nInstances})`;
  return null;
}

function start(level, nWords, nPictures, nInstances, listChoice) {
  const problem = checkSettings(nWords, nPictures, nInstances);
  if (problem) {
    document.body.innerHTML = `<p style="font-size:20px;color:#b00;margin:40px">Settings error: ${problem}</p>`;
    return;
  }
  document.body.innerHTML = '';
  runExperiment({ level, nWords, nPictures, nInstances, listChoice });
}

// Dropdown screen: shown only when the link has no settings in it.
function showSetupScreen() {
  const options = Object.entries(PRESETS).map(([name, p]) =>
    `<option value="${name}" ${name === 'medium' ? 'selected' : ''}>
       ${name[0].toUpperCase() + name.slice(1)}: ${p.words} words, ${p.pictures} pictures, ${p.instances} instances
     </option>`).join('');
  document.body.innerHTML = `
    <div class="setup">
      <h2>Experiment setup</h2>
      <label>Difficulty<br><select id="level">${options}</select></label>
      <label>List<br>
        <select id="list">
          <option value="random" selected>Random</option>
          <option value="0">List 0</option>
          <option value="1">List 1</option>
          <option value="2">List 2</option>
        </select>
      </label>
      <button id="start-btn" class="jspsych-btn">Start experiment</button>
    </div>`;
  document.getElementById('start-btn').addEventListener('click', () => {
    const level = document.getElementById('level').value;
    const listValue = document.getElementById('list').value;
    const p = PRESETS[level];
    start(level, p.words, p.pictures, p.instances, listValue === 'random' ? null : Number(listValue));
  });
}

// Link settings (e.g. ?level=easy&list=1, or ?words=9&pictures=4) skip the dropdown.
const params = new URLSearchParams(window.location.search);
const linkHasSettings = ['level', 'words', 'pictures', 'instances'].some(k => params.has(k));

if (linkHasSettings) {
  const level = PRESETS[params.get('level')] ? params.get('level') : 'medium';
  start(level,
        Number(params.get('words'))     || PRESETS[level].words,
        Number(params.get('pictures'))  || PRESETS[level].pictures,
        Number(params.get('instances')) || PRESETS[level].instances,
        params.has('list') ? Number(params.get('list')) : null);
} else {
  showSetupScreen();
}
