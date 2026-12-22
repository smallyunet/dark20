"use strict";
const el = (id) => document.getElementById(id);
const address = el("destination").textContent.trim();
const format = (n, digits = 0) =>
    n.toLocaleString("en-US", { maximumFractionDigits: digits });
const dollars = (n) => (n > 0 && n < 0.01 ? "< $0.01" : "$" + format(n, 2));
const supplyAt = (time) =>
    142400000000 + ((time - Date.UTC(2024, 0, 1)) / 60000) * 10000;
let price,
    balance,
    busy = false;

function calculate() {
    const amount = el("amount").valueAsNumber;
    const valid =
        Number.isFinite(amount) &&
        amount >= 0 &&
        !el("amount").validity.stepMismatch;
    el("value").textContent = valid && price ? dollars(amount * price) : "—";
    el("percent").textContent = valid
        ? format((amount / supplyAt(Date.now())) * 100, 14) + "%"
        : "—";
    el("multiple").textContent =
        valid && balance ? format(1 + amount / balance, 12) + "×" : "—";
}
el("amount").oninput = calculate;
function updatePrice() {
    el("usd").textContent =
        price && balance != null
            ? "≈ " + dollars(price * balance) + " USD · CoinGecko"
            : "USD estimate unavailable";
    calculate();
}
function render({ data, time }, cached) {
    if (
        data.address !== address ||
        !Number.isFinite(data.balance) ||
        data.balance < 0 ||
        !Number.isInteger(data.n_tx) ||
        !Number.isFinite(time)
    )
        throw Error("Invalid address data");
    balance = data.balance / 1e8;
    const supply = supplyAt(time);
    el("balance").textContent = format(balance, 2);
    el("count").textContent = format(data.n_tx);
    el("share").textContent = format((balance / supply) * 100, 4) + "%";
    el("supply").textContent =
        "Est. " + format(supply / 1e9, 2) + "B DOGE in total";
    el("status").className = cached ? "" : "ok";
    el("status").textContent =
        (cached ? "Snapshot · " : "Updated · ") +
        new Date(time).toLocaleString("en-US", {
            dateStyle: "medium",
            timeStyle: "short",
        }) +
        " · BlockCypher";
    updatePrice();
    const rows = [];
    const amounts = [];
    for (const tx of Array.isArray(data.txrefs) ? data.txrefs : []) {
        if (
            !tx ||
            tx.tx_input_n !== -1 ||
            !Number.isFinite(tx.value) ||
            !Number.isFinite(Date.parse(tx.confirmed)) ||
            !/^[a-f0-9]{64}$/i.test(tx.tx_hash)
        )
            continue;
        const amount = tx.value / 1e8;
        amounts.push(amount);
        const row = document.createElement("div"),
            link = document.createElement("a"),
            date = document.createElement("time"),
            value = document.createElement("b");
        row.className = "row";
        link.href = "https://dogechain.info/tx/" + tx.tx_hash;
        link.textContent =
            tx.tx_hash.slice(0, 7) + "…" + tx.tx_hash.slice(-5) + " ↗";
        date.dateTime = tx.confirmed;
        date.textContent = new Date(tx.confirmed).toLocaleString("en-US", {
            dateStyle: "medium",
            timeStyle: "short",
        });
        value.textContent = format(amount, 8) + " DOGE";
        row.append(link, date, value);
        rows.push(row);
    }
    el("list").replaceChildren(...rows);
    if (!rows.length)
        el("list").textContent = "No confirmed transfers to display.";
    el("largest").textContent = rows.length
        ? "Largest of the " +
          rows.length +
          " outputs shown · " +
          format(Math.max(...amounts), 8) +
          " DOGE"
        : "";
}
async function get(url) {
    const res = await fetch(url, {
        signal: AbortSignal.timeout(9000),
        cache: "no-store",
    });
    if (!res.ok) throw Error("Request failed");
    return res.json();
}
let latest;
async function refresh() {
    if (busy) return;
    busy = el("refresh").disabled = true;
    el("refresh").textContent = "Updating…";
    const quote = get(
        "https://api.coingecko.com/api/v3/simple/price?ids=dogecoin&vs_currencies=usd",
    )
        .then((data) => data.dogecoin.usd)
        .catch(() => null);
    try {
        const data = await get(
            "https://api.blockcypher.com/v1/doge/main/addrs/" +
                address +
                "?limit=10",
        );
        const next = { data, time: Date.now() };
        render(next, false);
        latest = next;
        try {
            localStorage.setItem("dark20-v2", JSON.stringify(next));
        } catch {}
    } catch {
        if (latest) render(latest, true);
        else {
            el("status").textContent = "Network data unavailable";
            el("list").textContent = "Transfers unavailable. Try refreshing.";
        }
    }
    const usd = await quote;
    price = Number.isFinite(usd) && usd > 0 ? usd : null;
    updatePrice();
    busy = el("refresh").disabled = false;
    el("refresh").textContent = "Refresh ↻";
}
async function start() {
    try {
        const saved = JSON.parse(localStorage.getItem("dark20-v2"));
        if (saved) {
            render(saved, true);
            latest = saved;
        }
    } catch {}
    if (!latest)
        get("snapshot.json")
            .then((snapshot) => {
                if (!latest) {
                    render(snapshot, true);
                    latest = snapshot;
                }
            })
            .catch(() => {});
    calculate();
    el("refresh").onclick = refresh;
    refresh();
    setInterval(() => {
        if (!document.hidden) refresh();
    }, 120000);
}
start();
el("copy").onclick = async () => {
    try {
        await navigator.clipboard.writeText(address);
        el("notice").textContent = "Address copied";
    } catch {
        const range = document.createRange();
        range.selectNodeContents(el("destination"));
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        el("notice").textContent = "Copy the selected address manually.";
    }
};
el("qr").onclick = () => {
    const img = el("image");
    img.hidden = !img.hidden;
    el("qr").setAttribute("aria-expanded", String(!img.hidden));
    el("qr").textContent = img.hidden ? "Show QR" : "Hide QR";
};
let context,
    gain,
    playing = false;
el("sound").onclick = async () => {
    const button = el("sound");
    button.disabled = true;
    try {
        if (!context) {
            context = new AudioContext();
            gain = context.createGain();
            gain.gain.value = 0;
            gain.connect(context.destination);
            for (const frequency of [55, 82.4, 110.2]) {
                const tone = context.createOscillator();
                tone.frequency.value = frequency;
                tone.connect(gain);
                tone.start();
            }
        }
        await context.resume();
        playing = !playing;
        gain.gain.setTargetAtTime(
            playing ? 0.035 : 0,
            context.currentTime,
            0.18,
        );
        button.setAttribute("aria-pressed", String(playing));
        button.querySelector("span").textContent = playing
            ? "Sound on"
            : "Sound off";
        button.disabled = false;
    } catch {
        button.querySelector("span").textContent = "Audio unavailable";
    }
};
