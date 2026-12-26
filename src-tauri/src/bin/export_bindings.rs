use std::path::PathBuf;

fn main() {
    let output = std::env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("../src/bindings.ts"));

    if let Err(error) = cat_desktop_lib::export_bindings(&output) {
        eprintln!("failed to export bindings to {}: {error}", output.display());
        std::process::exit(1);
    }
    println!("exported bindings to {}", output.display());
}
