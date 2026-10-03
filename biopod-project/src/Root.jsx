import { useState } from "react"
import App from "./App"

// Configurator root. Each visit gets a fresh configurator (remounted via key)
// and a new anonymous research session; sharing ends the visit.
export default function Root() {
  const [visit, setVisit] = useState(1)
  return <App key={visit} visit={visit} onNextVisitor={() => setVisit(v => v + 1)}/>
}
