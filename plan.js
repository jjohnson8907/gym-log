// Plan content: 8-week beginner progression, workouts, exercise info, warm-up and stretches.
"use strict";

const WEEKS = [
  { sets: 2, rest2: 2, reps: "12", short: "very easy", eff: "Very easy. Stop with 5 or more reps left.", rest: 90, days: ["A", "B"], c1: { min: 15, lvl: "easy" }, c2: { min: 15, lvl: "easy" }, fin: 5, hold: 15 },
  { sets: 2, rest2: 2, reps: "12", short: "easy", eff: "Easy. Stop with about 4 reps left.", rest: 90, days: ["A", "B"], c1: { min: 20, lvl: "easy" }, c2: { min: 20, lvl: "easy" }, fin: 5, hold: 15 },
  { sets: 2, rest2: 2, reps: "12", short: "moderate", eff: "Moderate. Stop with 3 to 4 reps left.", rest: 75, days: ["A", "B", "C"], c1: { min: 20, lvl: "moderate" }, c2: { min: 20, lvl: "moderate" }, fin: 10, hold: 20 },
  { sets: 3, rest2: 2, reps: "12", short: "3 reps left", eff: "Stop with about 3 reps left. Third set on the first 3 exercises only.", rest: 75, days: ["A", "B", "C"], c1: { min: 25, lvl: "moderate" }, c2: { min: 25, lvl: "moderate" }, fin: 10, hold: 20 },
  { sets: 3, rest2: 3, reps: "10–12", short: "2–3 reps left", eff: "Stop with 2 to 3 reps left.", rest: 75, days: ["A", "B", "C"], c1: { min: 25, lvl: "moderate" }, c2: { min: 25, rounds: 5, on: 1, off: 2 }, fin: 10, hold: 25 },
  { sets: 3, rest2: 3, reps: "10–12", short: "2–3 reps left", eff: "Stop with 2 to 3 reps left.", rest: 60, days: ["A", "B", "C"], c1: { min: 30, lvl: "moderate" }, c2: { min: 28, rounds: 6, on: 1, off: 2 }, fin: 10, hold: 25 },
  { sets: 3, rest2: 3, reps: "10", short: "2 reps left", eff: "A little heavier. Stop with 2 reps left.", rest: 60, days: ["A", "B", "C"], c1: { min: 30, lvl: "moderate" }, c2: { min: 26, rounds: 8, on: 1, off: 1 }, fin: 15, hold: 30 },
  { sets: 3, rest2: 3, reps: "10", short: "2 reps left", eff: "Stop with 2 reps left.", rest: 60, days: ["A", "B", "C"], c1: { min: 35, lvl: "moderate" }, c2: { min: 30, rounds: 10, on: 1, off: 1 }, fin: 15, hold: 30 }
];

// Session order within a week (also used by the reminder function on the server).
const ORDER = (w) => (w <= 2 ? ["A", "C1", "B", "C2"] : ["A", "C1", "B", "C", "C2"]);
// Example weekday layout: 0 = Sunday.
const SCHED = (w) => (w <= 2
  ? { 1: "A", 2: "C1", 4: "B", 6: "C2" }
  : { 1: "A", 2: "C1", 3: "B", 5: "C", 6: "C2" });

// t: w = reps + weight, bw = reps only, time = seconds
const WO = {
  A: { name: "Workout A", sub: "Machines, full body", ex: [
    { id: "legpress", n: "Leg press", eq: "Selectorized leg press", t: "w", cue: "Feet shoulder-width, lower back flat on the pad, never lock the knees.", easy: "Use a shorter range of motion, or do sit-to-stands from a bench." },
    { id: "chestpress", n: "Chest press", eq: "Chest press machine", t: "w", cue: "Handles level with mid-chest, shoulders down and back, elbows stay soft.", easy: "Incline push-up on the Smith bar." },
    { id: "latpull", n: "Lat pulldown", eq: "Lat pulldown machine", t: "w", cue: "Pull the bar to your upper chest, elbows toward your hips, small lean only.", easy: "Seated row machine." },
    { id: "legcurl", n: "Seated leg curl", eq: "Leg curl machine", t: "w", cue: "Pad just above the heels, curl smoothly, return slowly.", easy: "Glute bridge on a mat." },
    { id: "shpress", n: "Shoulder press", eq: "Shoulder press machine", t: "w", cue: "Ribs down, press up without shrugging, stop short of lockout.", easy: "Light seated dumbbell press." },
    { id: "plank", n: "Plank hold", eq: "Mat", t: "time", cue: "Straight line from head to heels, squeeze glutes, keep breathing.", easy: "Knees down, or hands on a bench." }] },
  B: { name: "Workout B", sub: "Cables and dumbbells, full body", ex: [
    { id: "goblet", n: "Goblet squat to bench", eq: "Dumbbell + bench", t: "w", cue: "Dumbbell at your chest, sit back until you touch the bench, stand tall.", easy: "No weight: plain sit-to-stand." },
    { id: "cablerow", n: "Seated cable row", eq: "Cable station", t: "w", cue: "Sit tall, pull the handle to your lower ribs, squeeze shoulder blades.", easy: "Seated row machine." },
    { id: "incdb", n: "Incline dumbbell press", eq: "Dumbbells + bench at about 30°", t: "w", unit: "each", cue: "Wrists over elbows, lower to chest level, press up and slightly in.", easy: "Chest press machine." },
    { id: "legext", n: "Leg extension", eq: "Leg extension machine", t: "w", cue: "Straighten smoothly, pause one second, lower slowly.", easy: "Shorter range, or leg press." },
    { id: "pushdown", n: "Triceps pushdown", eq: "Cable station, rope or bar", t: "w", cue: "Elbows pinned to your sides, only the forearms move.", easy: "Lighter weight with a one-second pause at the bottom." },
    { id: "curl", n: "Biceps curl", eq: "Dumbbells", t: "w", unit: "each", cue: "Elbows at your sides, no swinging, lower slowly.", easy: "Seated, one arm at a time." },
    { id: "deadbug", n: "Dead bug", eq: "Mat", t: "bw", reps: "8 per side", cue: "Lower back pressed to the floor, move opposite arm and leg slowly.", easy: "Move the legs only." }] },
  C: { name: "Workout C", sub: "Smith machine and mixed, full body", ex: [
    { id: "smithsq", n: "Smith squat", eq: "Smith machine, start with the bar alone", t: "w", cue: "Feet slightly ahead of the bar, sit down between your hips, knees track over toes.", easy: "Leg press." },
    { id: "incpush", n: "Incline push-up", eq: "Smith bar at waist height", t: "bw", cue: "Body in a straight line, chest to the bar, push away.", easy: "Raise the bar higher, or use the chest press machine." },
    { id: "rdl", n: "Romanian deadlift", eq: "Dumbbells", t: "w", unit: "each", cue: "Soft knees, push hips back, flat back, dumbbells slide down the thighs.", easy: "Back extension machine, or leg curl." },
    { id: "rowmach", n: "Seated row", eq: "Row machine", t: "w", cue: "Chest on the pad, pull elbows back, don't shrug.", easy: "Seated cable row." },
    { id: "abduct", n: "Hip abduction", eq: "Hip abduction machine", t: "w", cue: "Sit tall, push the knees out under control, return slowly.", easy: "Lighter weight, or side-lying leg raise on a mat." },
    { id: "latraise", n: "Lateral raise", eq: "Light dumbbells", t: "w", unit: "each", cue: "Slight elbow bend, raise to shoulder height only, lower slowly.", easy: "Bend the elbows more, or one arm at a time." },
    { id: "crunch", n: "Ab crunch", eq: "Ab crunch machine", t: "w", cue: "Curl your ribs toward your hips, don't pull with the arms.", easy: "Crunch on a mat." }] }
};
const CARDIO = { C1: "Cardio 1", C2: "Cardio 2" };
const MACHINES = ["Treadmill", "Elliptical", "Bike", "Stair climber", "Other"];

// Exercise descriptions. v = a demonstration video page found in search results; without v the app links to a YouTube search.
const MAYO = "https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/", MSX = "https://middlesexhealth.org/learning-center/videos/";
const INFO = {
  legpress: { m: "Quadriceps (front of thigh), glutes, hamstrings and calves.", s: "Set the seat so your knees start bent to about 90°. Feet flat in the middle of the platform, shoulder-width apart. Hold the handles.", x: "Locking the knees at the top. Knees caving inward. Hips or lower back lifting off the pad. Lowering so far that the knees bend well past 90°.", v: { u: MAYO + "leg-press/vid-20084684", src: "Mayo Clinic" } },
  chestpress: { m: "Chest, front of the shoulders and triceps.", s: "Set the seat so the handles line up with mid-chest. Back and head against the pad, feet flat on the floor.", x: "Locking the elbows. Arching the back off the pad. Letting the elbows travel far behind the body. Shrugging the shoulders.", v: { u: MAYO + "chest-press/vid-20084687", src: "Mayo Clinic" } },
  latpull: { m: "Lats (sides of the back), upper back and biceps.", s: "Set the thigh pad snug over your legs. Grip the bar a little wider than your shoulders, palms facing away. Sit tall with your chest up.", x: "Pulling the bar behind the neck. Leaning far back and using momentum. Shrugging. Letting the weight yank your arms back up.", v: { u: MAYO + "lat-pull-down/vid-20084683", src: "Mayo Clinic" } },
  legcurl: { m: "Hamstrings (back of thigh).", s: "Line your knees up with the machine's pivot. Lower pad just above your heels, thigh pad snug, back against the seat.", x: "Swinging the weight. Lifting the hips off the seat. Letting the pad snap back instead of returning slowly.", v: { u: MAYO + "seated-hamstring-curl/vid-20084685", src: "Mayo Clinic" } },
  shpress: { m: "Shoulders and triceps.", s: "Set the seat so the handles start about level with your shoulders. Back against the pad, feet flat.", x: "Arching the lower back. Shrugging toward the ears. Locking the elbows hard. Starting with the handles too low." },
  plank: { m: "Abdominals and deep core, with shoulders and glutes helping.", s: "Forearms on the mat with elbows under shoulders. Step the feet back so your body forms a straight line.", x: "Hips sagging or piking up. Holding your breath. Looking forward and craning the neck." },
  goblet: { m: "Quadriceps and glutes, with the core bracing.", s: "Stand in front of a bench, feet a little wider than your hips. Hold one dumbbell upright against your chest with both hands.", x: "Knees caving inward. Heels lifting. Dropping onto the bench instead of touching it lightly. Rounding the back." },
  cablerow: { m: "Upper and middle back, lats and biceps.", s: "Sit with knees slightly bent and feet braced. Hold the handle with arms straight and sit up tall.", x: "Rocking the torso back and forth. Rounding the back on the way forward. Shrugging. Pulling to the chest instead of the lower ribs.", v: { u: MAYO + "seated-row/vid-20084688", src: "Mayo Clinic" } },
  incdb: { m: "Upper chest, front of the shoulders and triceps.", s: "Set the bench to about 30°. Sit with the dumbbells on your thighs, lie back and bring them to chest level with elbows about 45° from your sides.", x: "Bench set too steep, which turns it into a shoulder press. Elbows flared straight out. Bouncing at the bottom. Arching the back." },
  legext: { m: "Quadriceps (front of thigh).", s: "Line your knees up with the pivot, back against the pad. The shin pad rests just above your ankles.", x: "Kicking the weight up fast. Letting it drop. Lifting the hips off the seat. Using more weight than you can pause with.", v: { u: MSX + "video-knee-extension-with-weight-machine", src: "Mayo Clinic video, hosted by Middlesex Health" } },
  pushdown: { m: "Triceps (back of the upper arm).", s: "Set the cable pulley high. Stand facing it, grip the bar or rope, and tuck your elbows against your sides.", x: "Elbows drifting forward and up. Leaning your body weight over the bar. Using the shoulders to push.", v: { u: MSX + "video-triceps-extension-with-weight-machine", src: "Mayo Clinic video, hosted by Middlesex Health" } },
  curl: { m: "Biceps (front of the upper arm) and forearms.", s: "Stand tall or sit, a dumbbell in each hand, palms facing forward, elbows at your sides.", x: "Swinging the body. Elbows drifting forward. Bending the wrists. Dropping the weight on the way down." },
  deadbug: { m: "Deep abdominals and core stability.", s: "Lie on your back. Arms straight up toward the ceiling, hips and knees bent to 90°. Press your lower back gently into the mat.", x: "Lower back arching off the floor. Moving too fast. Holding your breath." },
  smithsq: { m: "Quadriceps and glutes, with hamstrings helping.", s: "Set the bar just below shoulder height. Step under so it rests across your upper back, not your neck. Feet shoulder-width and slightly ahead of the bar. Lift and rotate the bar to unhook it.", x: "Knees caving inward. Heels lifting. Rounding the lower back. Forgetting to rotate the bar back onto the hooks at the end." },
  incpush: { m: "Chest, shoulders, triceps and core.", s: "Lock the Smith bar at about waist height. Hands a little wider than your shoulders, walk your feet back until your body is straight.", x: "Hips sagging. Elbows flared straight out to the sides. Only moving through half the range." },
  rdl: { m: "Hamstrings and glutes, with the lower back bracing.", s: "Stand with feet hip-width apart, a dumbbell in each hand in front of your thighs, knees slightly bent.", x: "Rounding the back. Turning it into a squat by bending the knees more. Letting the dumbbells drift away from the legs. Going lower than your hamstrings allow." },
  rowmach: { m: "Upper and middle back, lats and biceps.", s: "Set the seat so the handles are at chest height and the chest pad lets you just reach them with straight arms.", x: "Pulling away from the chest pad. Shrugging. Using momentum to jerk the weight.", v: { u: MAYO + "seated-row/vid-20084688", src: "Mayo Clinic (shown on a cable row; the movement is the same)" } },
  abduct: { m: "Outer hips and glutes.", s: "Sit back against the pad with the pads on the outside of your knees. Start with your knees together.", x: "Letting the weight slam closed. Leaning forward to use momentum. Using more weight than you can control." },
  latraise: { m: "Side of the shoulders.", s: "Stand tall with a light dumbbell in each hand at your sides, palms facing in, elbows slightly bent.", x: "Swinging the weights up. Raising above shoulder height. Shrugging. Going too heavy: this one works with light weights." },
  crunch: { m: "Abdominals.", s: "Set the seat so the pads or handles sit at your upper chest or shoulders. Feet anchored if the machine has foot pads.", x: "Pulling with the arms or hip flexors. Yanking the neck. Using momentum instead of curling the spine." }
};

// Warm-up before strength sessions and stretches after. Gentle, no bouncing.
const WARMUP = [
  { n: "Easy cardio", d: "5 minutes walking or cycling at a pace you could chat at." },
  { n: "Arm circles", d: "10 forward and 10 backward, small to large." },
  { n: "Sit-to-stand on a bench", d: "10 slow reps, no weight." },
  { n: "Hip hinges", d: "10 reps: hands on hips, push hips back with a flat back, stand up." },
  { n: "Light practice set", d: "Do the first exercise once with about half your working weight." }
];
const STRETCH = [
  { n: "Standing quad stretch", d: "Hold a rail, pull one heel toward your glute. 20–30 seconds each side." },
  { n: "Seated hamstring stretch", d: "Sit on a bench, one leg straight, lean forward from the hips. 20–30 seconds each side." },
  { n: "Hip flexor stretch", d: "Half-kneel on a mat, tuck the hips under and shift forward gently. 20–30 seconds each side." },
  { n: "Chest stretch", d: "Forearm on an upright, turn your body away slowly. 20–30 seconds each side." },
  { n: "Child's pose", d: "Kneel on a mat, sit back on your heels, reach your arms forward. 30 seconds." }
];
