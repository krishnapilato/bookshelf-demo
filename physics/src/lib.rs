//! Un libro portato a mano da un posto a un altro.
//!
//! Unità del Sistema Internazionale. La mano tira il libro lungo il percorso con una molla smorzata verso un punto
//! che si muove come un braccio (a scatto minimo); l'aria lo frena; il libro, tenuto per il dorso, oscilla come un
//! pendolo perché il suo peso resta indietro. Alla fine o si appoggia, e la mano lo accompagna, o lo lascia a un
//! dito dal ripiano: cade, batte, rimbalza appena.

/// Gravità, m/s².
const GRAVITY: f64 = 9.81;
/// Densità dell'aria, kg/m³.
const AIR: f64 = 1.2;
/// Un parallelepipedo di taglio: coefficiente di resistenza tipico.
const DRAG: f64 = 1.15;
/// Formato di un libro rilegato: altezza e profondità, m.
const HEIGHT: f64 = 0.21;
const DEPTH: f64 = 0.14;
/// Carta e tela insieme, kg/m³.
const DENSITY: f64 = 680.0;
/// Rigidezza e smorzamento del braccio: lo stesso braccio per tutti, quindi un libro pesante risponde più piano.
const ARM: f64 = 60.0;
const ARM_DAMPING: f64 = 8.5;
/// Il polso tiene il libro: rigidezza (N·m/rad) e smorzamento della rotazione.
const WRIST: f64 = 0.95;
const WRIST_DAMPING: f64 = 0.105;
/// Quanta della forza necessaria il braccio prevede da solo: il resto lo corregge sentendo l'errore.
const FORESIGHT: f64 = 0.86;
/// Da quanto in alto la mano lascia il libro sul ripiano, m.
const RELEASE: f64 = 0.011;
/// Legno e cartone: quanto rimbalzo resta.
const RESTITUTION: f64 = 0.24;
/// Passo d'integrazione, s.
const STEP: f64 = 1.0 / 2400.0;

/// Come finisce il movimento.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Landing {
    /// La mano lo accompagna fino al posto (una riga dell'elenco).
    Placed,
    /// La mano lo lascia appena sopra il ripiano.
    Dropped,
}

/// Un libro, per come si muove.
#[derive(Clone, Copy, Debug)]
pub struct Book {
    /// Massa, kg.
    pub mass: f64,
    /// Momento d'inerzia attorno al punto in cui lo si tiene, kg·m².
    pub inertia: f64,
    /// Faccia che sposta l'aria, m².
    pub area: f64,
}

impl Book {
    /// Dallo spessore del dorso, in metri.
    #[must_use]
    pub fn from_thickness(thickness: f64) -> Self {
        let mass = HEIGHT * DEPTH * thickness * DENSITY;
        Self {
            mass,
            // Parallelepipedo tenuto a metà altezza del dorso: la profondità fa da braccio.
            inertia: mass * (HEIGHT * HEIGHT / 12.0 + DEPTH * DEPTH / 3.0),
            area: HEIGHT * DEPTH,
        }
    }
}

/// Un istante del movimento.
#[derive(Clone, Copy, Debug, Default)]
pub struct Sample {
    /// Strada fatta: 0 alla partenza, 1 all'arrivo (può passarlo di poco).
    pub progress: f64,
    /// Quanto il libro resta indietro, in radianti.
    pub swing: f64,
    /// Distanza dal ripiano nell'ultimo tratto, m.
    pub drop: f64,
}

/// Il movimento intero.
#[derive(Clone, Debug)]
pub struct Motion {
    /// Durata, s.
    pub duration: f64,
    /// Quando tocca il posto per la prima volta, tra 0 e 1.
    pub contact: f64,
    /// Quantità di moto al contatto, kg·m/s: dice quanto il ripiano la sente.
    pub impulse: f64,
    /// Istanti a distanze uguali.
    pub samples: Vec<Sample>,
}

/// Il gesto di un braccio: parte e arriva fermo, con la minima variazione di accelerazione.
fn minimum_jerk(t: f64) -> f64 {
    let t = t.clamp(0.0, 1.0);
    t * t * t * (t * (6.0 * t - 15.0) + 10.0)
}

/// Quanto dura il gesto: cresce con la strada e, meno, con il peso.
fn gesture_time(book: &Book, distance: f64) -> f64 {
    (0.46 + 0.62 * distance.sqrt()) * (book.mass / 0.5).powf(0.16)
}

/// Porta il libro per `distance` metri e restituisce `count` istanti.
///
/// # Panics
/// Se `count` è minore di 2.
#[must_use]
pub fn carry(book: &Book, distance: f64, landing: Landing, count: usize) -> Motion {
    assert!(count >= 2, "servono almeno due istanti");
    let gesture = gesture_time(book, distance);
    let (mut x, mut v) = (0.0_f64, 0.0_f64);
    let (mut angle, mut spin) = (0.0_f64, 0.0_f64);
    let mut history = vec![Sample {
        drop: start_drop(landing),
        ..Sample::default()
    }];
    let mut fall = Fall::new(landing);
    let mut time = 0.0;
    loop {
        time += STEP;
        let target = distance * minimum_jerk(time / gesture);
        let air = 0.5 * AIR * DRAG * book.area * v * v.abs();
        let force = ARM * (target - x) - ARM_DAMPING * v + foreseen(book, distance, gesture, time);
        let acceleration = (force - air) / book.mass;
        v += acceleration * STEP;
        x += v * STEP;

        // Il peso sporge dalla mano di mezza profondità: accelerando resta indietro, frenando va avanti.
        let arm = DEPTH / 2.0;
        let lag = -book.mass * acceleration * arm * angle.cos();
        let torque = lag - air * arm - WRIST * angle - WRIST_DAMPING * spin;
        spin += torque / book.inertia * STEP;
        angle += spin * STEP;

        let arrived = time >= gesture && (distance - x).abs() < 0.0006 && v.abs() < 0.012;
        fall.step(arrived, time, book.mass);
        history.push(Sample {
            progress: x / distance,
            swing: angle,
            drop: fall.height,
        });
        let still = angle.abs() < 0.004 && spin.abs() < 0.03;
        if (arrived && still && fall.settled) || time > 4.0 {
            break;
        }
    }
    let contact = fall.contact.unwrap_or_else(|| first_arrival(&history));
    Motion {
        duration: time,
        contact: (contact / time).min(1.0),
        impulse: fall.impulse,
        samples: resample(&history, count),
    }
}

/// Quanto i vicini stringono un libro sullo scaffale, N.
const SQUEEZE: f64 = 4.2;
/// Attrito tra tele, e tra tela e legno, in moto.
const SLIDING_FRICTION: f64 = 0.4;
/// Quanto in fretta spinge la mano, m/s, e quanto è rigida la presa.
const HAND_SPEED: f64 = 0.34;
const GRIP: f64 = 150.0;
const GRIP_DAMPING: f64 = 10.0;

/// Le forze che trattengono un libro sullo scaffale: il suo peso sul ripiano e i vicini, sui due lati. Più è fuori,
/// meno superficie lo stringe.
fn friction(book: &Book, coefficient: f64, out: f64) -> f64 {
    coefficient * (book.mass * GRAVITY + 2.0 * SQUEEZE * (1.0 - out.clamp(0.0, 1.0)))
}

/// Rimette il libro tra i vicini: entra spinto, l'attrito lo rallenta man mano che lo stringono, e batte in fondo.
///
/// # Panics
/// Se `count` è minore di 2.
#[must_use]
pub fn push(book: &Book, distance: f64, count: usize) -> Motion {
    assert!(count >= 2, "servono almeno due istanti");
    let gesture = 0.36 * (book.mass / 0.5).powf(0.3);
    let (mut x, mut v, mut time) = (0.0_f64, 0.0_f64, 0.0);
    let mut history = vec![Sample::default()];
    let mut hit = None;
    loop {
        time += STEP;
        // Finito il gesto la mano continua a spingere, finché il libro non tocca il fondo.
        let more = (HAND_SPEED * (time - gesture * 0.8)).clamp(0.0, distance * 0.6);
        let hand = distance * minimum_jerk(time / gesture) + more;
        let force = 1.6 * GRIP * (hand - x) - GRIP_DAMPING * v;
        let out = 1.0 - x / distance;
        let drag = friction(book, SLIDING_FRICTION, out)
            * v.signum()
            * f64::from(u8::from(v.abs() > 1e-4));
        v += (force - drag) / book.mass * STEP;
        x += v * STEP;
        if x >= distance {
            x = distance;
            hit.get_or_insert((time, v * book.mass));
            v *= -0.12;
        }
        history.push(Sample {
            progress: x / distance,
            ..Sample::default()
        });
        let done = hit.is_some() && (distance - x) < distance * 0.004 && v.abs() < 0.01;
        if done || time > 3.0 {
            break;
        }
    }
    let (contact, impulse) = hit.unwrap_or((time, 0.0));
    Motion {
        duration: time,
        contact: contact / time,
        impulse,
        samples: resample(&history, count),
    }
}

/// La forza che il braccio sa già di dover mettere per quel gesto, senza aspettare l'errore.
fn foreseen(book: &Book, distance: f64, gesture: f64, time: f64) -> f64 {
    let t = (time / gesture).clamp(0.0, 1.0);
    let velocity = distance / gesture * 30.0 * t * t * (1.0 - t) * (1.0 - t);
    let acceleration = distance / (gesture * gesture) * 60.0 * t * (1.0 - t) * (1.0 - 2.0 * t);
    ARM_DAMPING * velocity + FORESIGHT * book.mass * acceleration
}

fn start_drop(landing: Landing) -> f64 {
    match landing {
        Landing::Placed => 0.0,
        Landing::Dropped => RELEASE,
    }
}

/// L'ultimo centimetro: caduta libera e rimbalzi sul legno.
struct Fall {
    height: f64,
    velocity: f64,
    released: bool,
    settled: bool,
    contact: Option<f64>,
    impulse: f64,
}

impl Fall {
    fn new(landing: Landing) -> Self {
        Self {
            height: start_drop(landing),
            velocity: 0.0,
            released: false,
            settled: landing == Landing::Placed,
            contact: None,
            impulse: 0.0,
        }
    }

    fn step(&mut self, arrived: bool, time: f64, mass: f64) {
        self.released |= arrived;
        if self.settled || !self.released {
            return;
        }
        self.velocity -= GRAVITY * STEP;
        self.height += self.velocity * STEP;
        if self.height > 0.0 {
            return;
        }
        self.height = 0.0;
        if self.contact.is_none() {
            self.contact = Some(time);
            self.impulse = -self.velocity * mass;
        }
        self.velocity *= -RESTITUTION;
        if self.velocity < 0.02 {
            self.velocity = 0.0;
            self.settled = true;
        }
    }
}

/// Quando la strada è quasi finita, per chi non cade.
#[allow(clippy::cast_precision_loss)]
fn first_arrival(history: &[Sample]) -> f64 {
    let index = history
        .iter()
        .position(|sample| sample.progress >= 0.985)
        .unwrap_or(history.len());
    index as f64 * STEP
}

#[allow(
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss
)]
fn resample(history: &[Sample], count: usize) -> Vec<Sample> {
    let last = history.len() - 1;
    let mut samples: Vec<Sample> = (0..count)
        .map(|i| {
            let position = i as f64 / (count - 1) as f64 * last as f64;
            let before = (position.floor() as usize).min(last);
            let after = (before + 1).min(last);
            let part = position - before as f64;
            let mix = |a: f64, b: f64| a + (b - a) * part;
            let (a, b) = (history[before], history[after]);
            Sample {
                progress: mix(a.progress, b.progress),
                swing: mix(a.swing, b.swing),
                drop: mix(a.drop, b.drop),
            }
        })
        .collect();
    // L'ultimo mezzo millimetro lo si annulla: il libro deve coincidere con il suo posto al pixel.
    if let Some(end) = samples.last_mut() {
        *end = Sample {
            progress: 1.0,
            swing: 0.0,
            drop: 0.0,
        };
    }
    samples
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIGHT: f64 = 0.018;
    const HEAVY: f64 = 0.042;

    fn motion(thickness: f64, distance: f64, landing: Landing) -> Motion {
        carry(&Book::from_thickness(thickness), distance, landing, 64)
    }

    fn most(samples: &[Sample], value: impl Fn(&Sample) -> f64) -> f64 {
        samples.iter().map(value).fold(0.0, f64::max)
    }

    #[test]
    fn a_book_weighs_what_a_book_weighs() {
        assert!((0.3..0.4).contains(&Book::from_thickness(LIGHT).mass));
        assert!((0.75..0.95).contains(&Book::from_thickness(HEAVY).mass));
    }

    #[test]
    fn it_starts_and_ends_exactly_in_place() {
        for landing in [Landing::Placed, Landing::Dropped] {
            let samples = motion(LIGHT, 0.4, landing).samples;
            assert!(samples[0].progress.abs() < 1e-9);
            let end = samples.last().copied().unwrap_or_default();
            assert!((end.progress - 1.0).abs() < 1e-9 && end.swing.abs() < 1e-9);
            assert!(end.drop.abs() < 1e-9);
        }
    }

    #[test]
    fn a_heavier_book_takes_longer() {
        for distance in [0.1, 0.3, 0.8] {
            let light = motion(LIGHT, distance, Landing::Placed).duration;
            let heavy = motion(HEAVY, distance, Landing::Placed).duration;
            assert!(heavy > light, "{distance}: {heavy} e {light}");
        }
    }

    #[test]
    fn it_lags_behind_when_it_starts_and_leans_forward_when_it_brakes() {
        let samples = motion(HEAVY, 0.6, Landing::Placed).samples;
        let behind = most(&samples, |sample| -sample.swing);
        let ahead = most(&samples, |sample| sample.swing);
        assert!((0.05..0.9).contains(&behind), "{behind}");
        assert!((0.03..0.9).contains(&ahead), "{ahead}");
    }

    #[test]
    fn it_never_shoots_past_its_place() {
        for thickness in [LIGHT, 0.028, HEAVY] {
            for distance in [0.05, 0.2, 0.5, 1.0] {
                let samples = motion(thickness, distance, Landing::Placed).samples;
                let reached = most(&samples, |sample| sample.progress);
                assert!(reached < 1.06, "{thickness} {distance}: {reached}");
            }
        }
    }

    #[test]
    fn pushing_it_back_slows_down_against_the_neighbours_and_stops_at_the_end() {
        for thickness in [LIGHT, 0.028, HEAVY] {
            let motion = push(&Book::from_thickness(thickness), 0.1, 64);
            assert!(motion.duration < 1.2, "{thickness}: {}", motion.duration);
            assert!(motion.impulse > 0.0);
            assert!(most(&motion.samples, |sample| sample.progress) <= 1.0 + 1e-9);
        }
    }

    #[test]
    fn it_always_comes_to_rest() {
        for thickness in [LIGHT, 0.028, HEAVY] {
            for distance in [0.05, 0.2, 0.5, 1.1] {
                for landing in [Landing::Placed, Landing::Dropped] {
                    let duration = motion(thickness, distance, landing).duration;
                    assert!(duration < 2.6, "{thickness} {distance}: {duration}");
                }
            }
        }
    }

    #[test]
    fn it_falls_as_gravity_says_and_hits_harder_if_it_is_heavier() {
        let light = motion(LIGHT, 0.4, Landing::Dropped);
        let heavy = motion(HEAVY, 0.4, Landing::Dropped);
        let speed = (2.0 * GRAVITY * RELEASE).sqrt();
        assert!((light.impulse / Book::from_thickness(LIGHT).mass - speed).abs() < 0.02);
        assert!(heavy.impulse > light.impulse * 1.8);
    }

    #[test]
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        clippy::cast_precision_loss
    )]
    fn a_bounce_is_always_lower_than_the_fall() {
        let motion = motion(0.028, 0.4, Landing::Dropped);
        let contact = (motion.contact * (motion.samples.len() - 1) as f64).ceil() as usize;
        let bounce = most(&motion.samples[contact..], |sample| sample.drop);
        assert!(bounce < RELEASE * 0.12, "{bounce}");
    }
}
