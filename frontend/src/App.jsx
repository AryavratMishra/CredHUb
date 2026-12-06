import { Routes, Route, NavLink, Link } from "react-router-dom";
import Home from "./pages/Home.jsx";
import Issuer from "./pages/Issuer.jsx";
import Holder from "./pages/Holder.jsx";
import Verify from "./pages/Verify.jsx";

export default function App() {
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">CredChain</Link>
        <nav>
          <NavLink to="/verify">Verify</NavLink>
          <NavLink to="/issuer">Issuer portal</NavLink>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/issuer" element={<Issuer />} />
          <Route path="/credential/:id" element={<Holder />} />
          <Route path="/verify" element={<Verify />} />
          <Route path="*" element={<p>Page not found. <Link to="/">Go home</Link></p>} />
        </Routes>
      </main>
      <footer>Prototype · Team All Rounders · demo data is fictional</footer>
    </>
  );
}
