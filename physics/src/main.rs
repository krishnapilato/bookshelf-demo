//! Writes the trajectory table the site reads: thicknesses by distances, for each way of arriving.

use bookshelf_physics::{Book, Landing, Motion, Sample, carry, push};

/// Spine thicknesses, m.
const THICKNESSES: [f64; 5] = [0.018, 0.023, 0.029, 0.035, 0.042];
/// Distances, m.
const DISTANCES: [f64; 5] = [0.06, 0.18, 0.36, 0.64, 1.1];
/// How far a book slides out before taking flight, m.
const OUT: f64 = 0.1;
/// Instants per motion.
const COUNT: usize = 56;

fn list(values: impl Iterator<Item = String>) -> String {
    format!("[{}]", values.collect::<Vec<_>>().join(","))
}

fn column(samples: &[Sample], scale: f64, value: impl Fn(&Sample) -> f64) -> String {
    // + 0.0 avoids "-0" in the table.
    list(
        samples
            .iter()
            .map(|sample| format!("{:.0}", (value(sample) * scale).round() + 0.0)),
    )
}

fn row(motion: &Motion, drops: bool) -> String {
    let drop = if drops {
        column(&motion.samples, 1e5, |sample| sample.drop)
    } else {
        "[]".to_owned()
    };
    format!(
        "{{\"duration\":{:.0},\"contact\":{:.3},\"impulse\":{:.3},\"progress\":{},\"swing\":{},\"drop\":{drop}}}",
        motion.duration * 1e3,
        motion.contact,
        motion.impulse,
        column(&motion.samples, 1e3, |sample| sample.progress),
        column(&motion.samples, 1e3, |sample| sample.swing),
    )
}

fn table(landing: Landing) -> String {
    list(THICKNESSES.iter().map(|&thickness| {
        let book = Book::from_thickness(thickness);
        list(DISTANCES.iter().map(|&distance| {
            row(
                &carry(&book, distance, landing, COUNT),
                landing == Landing::Dropped,
            )
        }))
    }))
}

/// Back between neighbours: the distance is fixed, only the book changes.
fn on_the_shelf(motion: impl Fn(&Book, f64, usize) -> Motion) -> String {
    list(THICKNESSES.iter().map(|&thickness| {
        let book = Book::from_thickness(thickness);
        format!("[{}]", row(&motion(&book, OUT, COUNT), false))
    }))
}

fn main() {
    println!(
        "{{\"thicknesses\":{},\"distances\":{},\"placed\":{},\"dropped\":{},\"pushed\":{}}}",
        list(THICKNESSES.iter().map(ToString::to_string)),
        list(DISTANCES.iter().map(ToString::to_string)),
        table(Landing::Placed),
        table(Landing::Dropped),
        on_the_shelf(push),
    );
}
