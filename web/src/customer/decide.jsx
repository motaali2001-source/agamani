import { useState } from "react";
import { Clock3, Minus, Plus, RotateCcw } from "lucide-react";
import { inr } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Button, Diet, Empty, Failed, Photo, Segmented, TopBar } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";
import "./decide.css";

/** Three full meals within a budget, picked from restaurants open right now. */
export function DecidePage() {
  const { spot, addLines, veg } = useStore(),
    { back, go } = useRouter(),
    [people, setPeople] = useState(2),
    [budget, setBudget] = useState(400),
    [diet, setDiet] = useState(veg ? "veg" : "any"),
    [turn, setTurn] = useState(0);
  const ask = `/decide${query({ lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4), people, budget: budget * 100, diet, turn })}`,
    { data, error, refresh } = useLoad(ask, () => api.get(ask), { keep: false });
  const take = async m => {
    const place = { id: m.rest.id, slug: m.rest.slug, name: m.rest.name, photo: m.card.photo },
      lines = m.picks.map(p => ({
        id: p.item.id,
        name: p.item.name,
        diet: p.item.diet,
        photo: p.item.photo,
        unit: p.price,
        qty: p.qty,
        size: p.size,
        extras: [],
        about: p.sizeName,
        note: ""
      }));
    if (await addLines(place, lines)) go("/cart");
  };
  return (
    <main className="page decide">
      <TopBar title="Plan a meal" onBack={() => back()} />
      <section className="decide-ask">
        <div className="between">
          <span>People</span>
          <span className="count">
            <button
              type="button"
              aria-label="One less"
              disabled={people < 2}
              onClick={() => setPeople(people - 1)}
            >
              <Minus size={18} />
            </button>
            <output>{people}</output>
            <button
              type="button"
              aria-label="One more"
              disabled={people > 9}
              onClick={() => setPeople(people + 1)}
            >
              <Plus size={18} />
            </button>
          </span>
        </div>
        <label>
          <span className="between">
            <span>Spend up to</span>
            <b>₹{budget}</b>
          </span>
          <input
            type="range"
            min={100}
            max={2000}
            step={50}
            value={budget}
            onChange={e => setBudget(Number(e.target.value))}
            aria-label="Budget in rupees"
          />
        </label>
        <Segmented
          label="Food"
          value={diet}
          onChange={setDiet}
          options={[
            ["any", "Anything"],
            ["veg", "Veg"],
            ["egg", "Egg"],
            ["nonveg", "Non-veg"]
          ]}
        />
      </section>
      <div className="pad">
        {error && !data ? (
          <Failed error={error} retry={refresh} />
        ) : !data ? (
          <Bones count={2} />
        ) : data.meals.length ? (
          <>
            {data.meals.map(m => (
              <article key={m.rest.id} className="meal">
                <div className="meal-photos">
                  {m.picks.slice(0, 3).map(p => (
                    <Photo key={p.item.id} src={p.item.photo || m.card.photo} />
                  ))}
                </div>
                <h2>{m.rest.name}</h2>
                <p className="meal-when">
                  <Clock3 size={15} strokeWidth={2.4} aria-hidden />
                  {m.card.eta.text.replace("min", "mins")}
                </p>
                <ul>
                  {m.picks.map(p => (
                    <li key={p.item.id}>
                      <Diet kind={p.item.diet} />
                      {p.qty} x {p.item.name}
                      {p.sizeName && `, ${p.sizeName}`}
                    </li>
                  ))}
                </ul>
                <div className="between">
                  <span>
                    <b>{inr(m.total)}</b>
                    <small> about {inr(m.each)} each</small>
                  </span>
                  <Button size="small" onClick={() => take(m)}>
                    Add to cart
                  </Button>
                </div>
              </article>
            ))}
            <Button kind="quiet" wide icon={RotateCcw} onClick={() => setTurn(turn + 1)}>
              Show me others
            </Button>
          </>
        ) : (
          <Empty title="Nothing fits that budget" text="Raise it a little, or change the kind of food." />
        )}
      </div>
    </main>
  );
}
