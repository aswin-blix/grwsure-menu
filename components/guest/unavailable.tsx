/** Shown instead of a menu while the restaurant's account is offline (cancelled by GRWSURE). */
export default function Unavailable({ name }: { name: string }) {
  return <main className="guest outlet-menus outlet-unavailable">
    <p className="outlet-name">{name}</p>
    <h1>Menu not available</h1>
    <p className="outlet-tagline">This menu isn't available right now. Please ask the staff for a menu.</p>
    <footer>Powered by GRWSURE</footer>
  </main>;
}
