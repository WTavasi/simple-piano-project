//DOM References
//Grab handles to the canvas and all the control elements.

const canvas           = document.getElementById('pianoCanvas');
const ctx              = canvas.getContext('2d');    

const volumeSlider     = document.getElementById('volumeSlider');
const volumeReadout    = document.getElementById('volumeReadout');
const instrumentSelect = document.getElementById('instrumentSelect');
const transposeSlider  = document.getElementById('transposeSlider');
const transposeReadout = document.getElementById('transposeReadout');
const noteDisplay      = document.getElementById('noteDisplay');

//Canvas dimensions
//Constants that define how big each key is and how many keys are to be drawn.
const WHITE_KEY_WIDTH  = 46;
const WHITE_KEY_HEIGHT = 180;
const BLACK_KEY_WIDTH  = 28;
const BLACK_KEY_HEIGHT = 110;

//2 octaves = 7 white keys per octave × 2 = 14 white keys total
const NUM_WHITE_KEYS = 14;

//Total canvas size (height adds 40px for the top decorative strip)
canvas.width  = WHITE_KEY_WIDTH * NUM_WHITE_KEYS;
canvas.height = WHITE_KEY_HEIGHT + 40;

//Application Stage (where the application logic relies on)
//Each note has a name and a base frequency in Hz. I did this for 2 octaves worth as shown above
//The next two sections define the white and black keys separately due to their difference in geometry and visual style
const whiteNotes = [
  { name: 'C3',  freq: 130.81 },
  { name: 'D3',  freq: 146.83 },
  { name: 'E3',  freq: 164.81 },
  { name: 'F3',  freq: 174.61 },
  { name: 'G3',  freq: 196.00 },
  { name: 'A3',  freq: 220.00 },
  { name: 'B3',  freq: 246.94 },
  { name: 'C4',  freq: 261.63 },
  { name: 'D4',  freq: 293.66 },
  { name: 'E4',  freq: 329.63 },
  { name: 'F4',  freq: 349.23 },
  { name: 'G4',  freq: 392.00 },
  { name: 'A4',  freq: 440.00 },
  { name: 'B4',  freq: 493.88 }
];

const blackNotes = [
  { name: 'C#3', freq: 138.59, slot: 0  },
  { name: 'D#3', freq: 155.56, slot: 1  },
  { name: 'F#3', freq: 185.00, slot: 3  },
  { name: 'G#3', freq: 207.65, slot: 4  },
  { name: 'A#3', freq: 233.08, slot: 5  },
  { name: 'C#4', freq: 277.18, slot: 7  },
  { name: 'D#4', freq: 311.13, slot: 8  },
  { name: 'F#4', freq: 369.99, slot: 10 },
  { name: 'G#4', freq: 415.30, slot: 11 },
  { name: 'A#4', freq: 466.16, slot: 12 }
];

//Key objects (Application + Geometry stages)
//White keys evenly spaced across the canvas width
const whiteKeys = whiteNotes.map((note, i) => ({
  ...note,
  x:       i * WHITE_KEY_WIDTH,   //Geometry: x position based on index
  y:       40,                    //Geometry: offset below the top strip
  w:       WHITE_KEY_WIDTH,
  h:       WHITE_KEY_HEIGHT,
  pressed: false,                 //Application: tracks visual press state
  type:    'white'
}));

//Black keys positioned so they sit over the gap between two white keys
const blackKeys = blackNotes.map(note => ({
  ...note,
  x:       (note.slot + 1) * WHITE_KEY_WIDTH - (BLACK_KEY_WIDTH / 2),
  y:       40,
  w:       BLACK_KEY_WIDTH,
  h:       BLACK_KEY_HEIGHT,
  pressed: false,
  type:    'black'
}));

//Application stage
//The variables below track the current settings chosen by the user
let audioCtx   = null;                              //created on first key press
let volume     = parseFloat(volumeSlider.value);    //0.0–1.0
let instrument = instrumentSelect.value;            //options are piano, organ, synth, flute
let transpose  = parseInt(transposeSlider.value);   //-8 to +8 semitones

//Control event listeners 
//When the user moves a slider or picks a new instrument the application state variables are updated.
volumeSlider.addEventListener('input', () => {
  volume = parseFloat(volumeSlider.value);
  volumeReadout.textContent = Math.round(volume * 100) + '%';
});
instrumentSelect.addEventListener('change', () => {
  instrument = instrumentSelect.value;
});
transposeSlider.addEventListener('input', () => {
  transpose = parseInt(transposeSlider.value);
  // Show a + sign for positive values so it's clear which direction we're shifting
  const sign = transpose > 0 ? '+' : '';
  transposeReadout.textContent = sign + transpose;
});

//Audio synthesis
//Sound generation is part of the application logic, so I use the Web Audio API to create sound generators and shape their volume
/*Each instrument uses a different waveform and envelope:
  Piano  → sine,     fast attack, medium decay
  Organ  → sine×2,   steady sustain, slow release
  Synth  → sawtooth, fast attack, filtered decay
  Flute  → sine,     slow attack, long decay
*/
function playNote(baseFreq, noteName) {

  //Browsers require a user gesture before creating an AudioContext. I created it at this point to satisfy that rule when a key is pressed.
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }

  /*
    Transpose: Each semitone step multiplies frequency by 2^(1/12).
    This is the standard musical formula for equal temperament tuning.
    e.g. +12 semitones = one full octave up (freq × 2).
  */
  const freq = baseFreq * Math.pow(2, transpose / 12);

  //A gain node controls the volume of this note over time
  const gainNode = audioCtx.createGain();
  gainNode.connect(audioCtx.destination);
  gainNode.gain.setValueAtTime(0, audioCtx.currentTime);  // start silent

  const now = audioCtx.currentTime;

  if (instrument === 'piano') {
    /*
      Piano sound: sine wave with a quick attack and natural decay.
      The note fades out on its own, just like a struck piano string.
    */
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.connect(gainNode);
    gainNode.gain.linearRampToValueAtTime(volume, now + 0.01);     //fast attack (10ms)
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 1.5);  //natural decay
    osc.start(now);
    osc.stop(now + 1.5);

  } else if (instrument === 'organ') {
    /*
      Organ sound: layered sine waves — one at the base pitch and one
      an octave above. This gives it the full, round "pipe organ" tone.
      It sustains longer before fading.
    */
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);   // octave harmonic
    osc1.connect(gainNode);
    osc2.connect(gainNode);
    gainNode.gain.linearRampToValueAtTime(volume * 0.6, now + 0.05);
    gainNode.gain.setValueAtTime(volume * 0.6, now + 1.2);         //hold
    gainNode.gain.linearRampToValueAtTime(0.001, now + 1.6);       //release
    osc1.start(now); osc1.stop(now + 1.6);
    osc2.start(now); osc2.stop(now + 1.6);

  } else if (instrument === 'synth') {
    /*
      Synth sound: sawtooth wave — naturally rich in harmonics, giving
      that buzzy electronic feel. A low-pass filter softens the edge.
    */
    const osc    = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, now);   //cut off harsh high frequencies
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    osc.connect(filter);
    filter.connect(gainNode);
    gainNode.gain.linearRampToValueAtTime(volume, now + 0.02);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    osc.start(now);
    osc.stop(now + 1.2);

  } else if (instrument === 'flute') {
    /*
      Flute sound: pure sine wave with a slower attack to mimic breath.
      The gradual fade-in gives that soft, breathy entry.
    */
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.connect(gainNode);
    gainNode.gain.linearRampToValueAtTime(volume * 0.8, now + 0.12);  // slow attack
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 2.0);     // long fade
    osc.start(now);
    osc.stop(now + 2.0);
  }

  //Update the note name display below the canvas
  const transposeLabel = transpose !== 0 ? ` (${transpose > 0 ? '+' : ''}${transpose})` : '';
  noteDisplay.textContent = noteName + transposeLabel;
}

//Hit testing
//Application Stage: When the user clicks the canvas, we need to figure out which key they clicked on. We compare the click coordinates against each key's stored geometry.
//Black keys are checked first since they visually are overlapping the white keys, which could cause the keys below to lightup
function getKeyAtPoint(mx, my) {
  for (const key of blackKeys) {
    if (mx >= key.x && mx <= key.x + key.w &&
        my >= key.y && my <= key.y + key.h) {
      return key;
    }
  }
  for (const key of whiteKeys) {
    if (mx >= key.x && mx <= key.x + key.w &&
        my >= key.y && my <= key.y + key.h) {
      return key;
    }
  }

  return null;  //click didn't land on any key
}

//Input event handling
//Application Stage (listen for mouse clicks and touch events on the canvas) 
/* When one fires:
    1. Convert the event coordinates to canvas space
    2. Find which key was hit
    3. Mark it pressed, play the note, then release it
*/

function handlePress(event) {
  event.preventDefault();  // stops the page scrolling on touch devices
  const rect = canvas.getBoundingClientRect();
  //Handle both mouse and touch input
  const clientX = event.touches ? event.touches[0].clientX : event.clientX;
  const clientY = event.touches ? event.touches[0].clientY : event.clientY;

  /*
    Scale the click position from screen pixels to canvas pixels.
    If the browser CSS renders the canvas at a different size than its
    internal pixel dimensions, we need this correction — otherwise
    hit testing would be off.
  */
  const scaleX = canvas.width  / rect.width;
  const scaleY = canvas.height / rect.height;
  const mx = (clientX - rect.left) * scaleX;
  const my = (clientY - rect.top)  * scaleY;

  const key = getKeyAtPoint(mx, my);
  if (!key) return;  // nothing was clicked

  // Mark the key as pressed and trigger a redraw + sound
  key.pressed = true;
  playNote(key.freq, key.name);
  drawPiano();  // immediate visual feedback

  // After 200ms, release the key visually
  setTimeout(() => {
    key.pressed = false;
    drawPiano();
  }, 200);
}

canvas.addEventListener('mousedown',  handlePress);
canvas.addEventListener('touchstart', handlePress, { passive: false });


//Drawing functions
function drawTopStrip() {
  /*
    Draws the decorative header strip above the keys.
    GEOMETRY: The rectangle covers the full width, 40px tall.
    RASTERIZATION: createLinearGradient + fillRect converts it to
    a smooth gradient of pixels across the strip.
  */
  const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
  grad.addColorStop(0,   '#1a1a2e');
  grad.addColorStop(0.5, '#16213e');
  grad.addColorStop(1,   '#1a1a2e');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, 40);

  // RASTERIZATION: draw the title text centred in the strip
  ctx.fillStyle    = '#f5c842';
  ctx.font         = '600 13px "Courier New", Courier, monospace';
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('◈  CANVAS PIANO  ◈', canvas.width / 2, 20); 
}


function drawWhiteKeys() {
  /*
    Draws all 14 white keys.
    GEOMETRY STAGE: Each key's rectangle is defined by x, y, w, h
    RASTERIZATION STAGE: ctx.fillRect, ctx.strokeRect, and ctx.fill are the rasterization calls
  */
  for (const key of whiteKeys) {

    //GEOMETRY: retrieve the key's 2D shape coordinates
    const x = key.x;
    const y = key.y;
    const w = key.w - 1;  // 1px gap so keys look separated
    const h = key.h;

    if (key.pressed) {
      //RASTERIZATION: pressed key → warm gold gradient
      const pressGrad = ctx.createLinearGradient(x, y, x, y + h);
      pressGrad.addColorStop(0, '#f5e06a');
      pressGrad.addColorStop(1, '#c8a800');
      ctx.fillStyle = pressGrad;
    } else {
      //RASTERIZATION: normal key → ivory gradient
      const keyGrad = ctx.createLinearGradient(x, y, x, y + h);
      keyGrad.addColorStop(0,    '#f8f5ec');
      keyGrad.addColorStop(0.85, '#ede8dc');
      keyGrad.addColorStop(1,    '#d8d2c4');
      ctx.fillStyle = keyGrad;
    }

    ctx.fillRect(x, y, w, h);

    //RASTERIZATION: key border
    ctx.strokeStyle = '#555';
    ctx.lineWidth   = 1;
    ctx.strokeRect(x, y, w, h);

    //RASTERIZATION: note name label at the bottom of each key
    ctx.fillStyle    = key.pressed ? '#1a1a2e' : '#888';
    ctx.font         = '10px "Courier New", Courier, monospace';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(key.name, x + w / 2, y + h - 6); 

    //GEOMETRY + RASTERIZATION: small rounded highlight strip at the top of each key
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.roundRect(x + 4, y + 4, w - 8, 18, 3);
    ctx.fill();                                  
  }
}


function drawBlackKeys() {
  /*
    Draws all 10 black keys (5 per octave × 2 octaves).

    GEOMETRY STAGE: Black keys are positioned so they overlap
    the boundary between two white keys. The x coordinate was
    calculated as: (slot + 1) × white key width − half the black key width.

    RASTERIZATION STAGE: fillRect, strokeRect, and fill convert the
    geometric shapes into the dark pixels you see on screen.
  */
  for (const key of blackKeys) {

    const x = key.x;
    const y = key.y;
    const w = key.w;
    const h = key.h;

    if (key.pressed) {
      //RASTERIZATION: pressed black key to gold glow gradient
      const pressGrad = ctx.createLinearGradient(x, y, x, y + h);
      pressGrad.addColorStop(0, '#c8a800');
      pressGrad.addColorStop(1, '#7a6500');
      ctx.fillStyle = pressGrad;
    } else {
      //RASTERIZATION: normal black key to dark gradient (gives a 3D look)
      const keyGrad = ctx.createLinearGradient(x, y, x, y + h);
      keyGrad.addColorStop(0,   '#333');
      keyGrad.addColorStop(0.4, '#1a1a1a');
      keyGrad.addColorStop(1,   '#000');
      ctx.fillStyle = keyGrad;
    }
    ctx.fillRect(x, y, w, h);

    //RASTERIZATION: thin left-edge highlight adds depth
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(x, y, 3, h - 10);

    //RASTERIZATION: key outline
    ctx.strokeStyle = '#000';
    ctx.lineWidth   = 1;
    ctx.strokeRect(x, y, w, h);

    //GEOMETRY + RASTERIZATION: rounded bottom cap on black key
    ctx.fillStyle = key.pressed ? '#c8a800' : '#111';
    ctx.beginPath();
    ctx.roundRect(x + 2, y + h - 14, w - 4, 12, [0, 0, 4, 4]);
    ctx.fill();
  }
}

function drawPiano() {
  /*
    Master draw function —(called whenever the visual state changes)
    The whole canvas is cleared then redrawn from scratch each time. 
    White keys are drawn first, then black keys on top of them.
  */

  //RASTERIZATION: wipe the canvas
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  //RASTERIZATION: solid dark background
  ctx.fillStyle = '#0d0d1a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawTopStrip();   //header strip
  drawWhiteKeys();  //white keys (drawn first, sits behind black keys)
  drawBlackKeys();  //black keys (drawn on top)
}


//Initial render
//Draw the piano as soon as the script loads.
drawPiano();
