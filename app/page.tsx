import QRCode from "qrcode";
import Home from "../components/home/home";
import "./home.css";

/** The hero's QR code opens the demo menu on this site. Without SITE_URL (local builds) it uses the live address. */
function demoQr() {
  const site = (process.env.SITE_URL || "https://grwsure-menu.vercel.app").replace(/\/+$/, "");
  const { modules } = QRCode.create(site + "/demo/", { errorCorrectionLevel: "M" });
  return { bits: Array.from(modules.data, bit => (bit ? "1" : "0")).join(""), size: modules.size };
}

export default function Page() {
  return <Home qr={demoQr()} />;
}
