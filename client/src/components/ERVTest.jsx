import { useState } from 'react';

function ERV() {
  const [step, setStep] = useState(1);
  const [location, setLocation] = useState('');
  const [user, setUser] = useState('');
  const [period, setPeriod] = useState('');
  const [data, setData] = useState([]);

  const handleNext = () => setStep(step + 1);
  const handleBack = () => setStep(step - 1);

  const fetchData = async () => {
    const res = await fetch(
      `http://localhost:3001/api/erv?period=${period}&user=${user}&device=${location}`
    );
    const json = await res.json();
    setData(json);
    setStep(4);
  };

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {step === 1 && (
        <div className="space-y-4">
          <h2 className="text-xl font-bold">1. Izaberite lokaciju (uređaj)</h2>
          <select
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="p-2 border rounded w-full"
          >
            <option value="">-- Odaberite uređaj --</option>
            <option value="uredjaj1">Uređaj 1</option>
            <option value="uredjaj2">Uređaj 2</option>
          </select>
          <div className="flex justify-end">
            <button
              disabled={!location}
              onClick={handleNext}
              className="bg-blue-500 text-white px-4 py-2 rounded disabled:opacity-50"
            >
              Dalje
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <h2 className="text-xl font-bold">
            2. Izaberite korisnika (RFD code)
          </h2>
          <select
            value={user}
            onChange={(e) => setUser(e.target.value)}
            className="p-2 border rounded w-full"
          >
            <option value="">-- Odaberite korisnika --</option>
            <option value="27">Marko Milankov</option>
            <option value="28">Petar Petrović</option>
          </select>
          <div className="flex justify-between">
            <button onClick={handleBack} className="px-4 py-2 border rounded">
              Nazad
            </button>
            <button
              disabled={!user}
              onClick={handleNext}
              className="bg-blue-500 text-white px-4 py-2 rounded disabled:opacity-50"
            >
              Dalje
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <h2 className="text-xl font-bold">3. Izaberite vremenski interval</h2>
          <div className="flex gap-2">
            {['today', 'yesterday', 'week', 'month'].map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-4 py-2 rounded border ${
                  period === p ? 'bg-blue-500 text-white' : ''
                }`}
              >
                {p === 'today' && 'Danas'}
                {p === 'yesterday' && 'Juče'}
                {p === 'week' && 'Nedelja'}
                {p === 'month' && 'Mesec'}
              </button>
            ))}
          </div>
          <div className="flex justify-between">
            <button onClick={handleBack} className="px-4 py-2 border rounded">
              Nazad
            </button>
            <button
              disabled={!period}
              onClick={fetchData}
              className="bg-green-500 text-white px-4 py-2 rounded disabled:opacity-50"
            >
              Prikaži izveštaj
            </button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div>
          <h2 className="text-xl font-bold mb-4">
            Sumarni pregled radnog vremena ({period})
          </h2>
          <button
            onClick={() => setStep(1)}
            className="mb-4 px-4 py-2 border rounded"
          >
            Nazad na početak
          </button>
          <table className="w-full border-collapse border text-sm">
            <thead>
              <tr className="bg-gray-100">
                <th className="border p-2">Datum</th>
                <th className="border p-2">Dolazak</th>
                <th className="border p-2">Odlazak</th>
                <th className="border p-2">Ukupno</th>
                <th className="border p-2">Prekovremeno</th>
              </tr>
            </thead>
            <tbody>
              {data.map((r, i) => (
                <tr key={i}>
                  <td className="border p-2">{r.datum}</td>
                  <td className="border p-2">{r.dolazak}</td>
                  <td className="border p-2">{r.odlazak}</td>
                  <td className="border p-2">{r.ukupno}</td>
                  <td className="border p-2">{r.prekovremeno}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default ERV;
