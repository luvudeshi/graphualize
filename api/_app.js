//#region src/state/documents.ts
var SESSION_VERSION = 1;
var isRecord = (value) => typeof value === "object" && value !== null;
var finite = (value, fallback) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
/** Reads a stored working document, by the rules above. */
var readSession = (raw) => {
	try {
		const parsed = JSON.parse(raw);
		if (!isRecord(parsed)) return null;
		if (parsed.version !== void 0 && parsed.version !== SESSION_VERSION) return null;
		const graph = parsed.graph;
		if (!isRecord(graph) || !Array.isArray(graph.vertices) || !Array.isArray(graph.edges)) return null;
		const seenVertices = /* @__PURE__ */ new Set();
		const vertices = graph.vertices.flatMap((candidate, index) => {
			if (!isRecord(candidate) || typeof candidate.id !== "string") return [];
			if (seenVertices.has(candidate.id)) return [];
			seenVertices.add(candidate.id);
			return [{
				id: candidate.id,
				label: typeof candidate.label === "string" ? candidate.label : String(index + 1),
				x: finite(candidate.x, 0),
				y: finite(candidate.y, 0)
			}];
		});
		const seenEdges = /* @__PURE__ */ new Set();
		const edges = graph.edges.flatMap((candidate) => {
			if (!isRecord(candidate)) return [];
			const { id, source, target } = candidate;
			if (typeof id !== "string" || typeof source !== "string" || typeof target !== "string") return [];
			if (seenEdges.has(id) || !seenVertices.has(source) || !seenVertices.has(target)) return [];
			seenEdges.add(id);
			const weight = typeof candidate.weight === "number" && Number.isFinite(candidate.weight) ? candidate.weight : void 0;
			return [weight === void 0 ? {
				id,
				source,
				target
			} : {
				id,
				source,
				target,
				weight
			}];
		});
		return {
			id: typeof parsed.id === "string" ? parsed.id : "session",
			name: typeof parsed.name === "string" ? parsed.name : "Untitled graph",
			graph: {
				vertices,
				edges,
				directed: Boolean(graph.directed),
				weighted: Boolean(graph.weighted)
			},
			savedId: typeof parsed.savedId === "string" ? parsed.savedId : null,
			namedByUser: typeof parsed.namedByUser === "boolean" ? parsed.namedByUser : typeof parsed.name === "string" && parsed.name !== "Untitled graph"
		};
	} catch {
		return null;
	}
};
//#endregion
//#region src/graph/model/graph.ts
var DEFAULT_WEIGHT = 1;
/**
* An immutable, indexed view over a {@link GraphDocument}.
*
* Construction is O(V + E) and builds every adjacency structure the analysis
* layer needs, so individual algorithms stay short. Instances are never
* mutated; the store creates a new `Graph` whenever the document changes.
*/
var Graph = class {
	directed;
	weighted;
	vertices;
	edges;
	vertexById;
	edgeById;
	/** Undirected adjacency (both endpoints), used for most structural work. */
	adj;
	out;
	inc;
	incident;
	degreeMap;
	outDegreeMap;
	inDegreeMap;
	indexById;
	pairKeys;
	structureKeyCache = null;
	displayKeyCache = null;
	constructor(doc) {
		this.directed = doc.directed;
		this.weighted = doc.weighted;
		this.vertices = doc.vertices;
		this.vertexById = /* @__PURE__ */ new Map();
		this.edgeById = /* @__PURE__ */ new Map();
		this.adj = /* @__PURE__ */ new Map();
		this.out = /* @__PURE__ */ new Map();
		this.inc = /* @__PURE__ */ new Map();
		this.incident = /* @__PURE__ */ new Map();
		this.degreeMap = /* @__PURE__ */ new Map();
		this.outDegreeMap = /* @__PURE__ */ new Map();
		this.inDegreeMap = /* @__PURE__ */ new Map();
		this.indexById = /* @__PURE__ */ new Map();
		this.pairKeys = /* @__PURE__ */ new Map();
		doc.vertices.forEach((v, i) => {
			this.vertexById.set(v.id, v);
			this.indexById.set(v.id, i);
			this.adj.set(v.id, []);
			this.out.set(v.id, []);
			this.inc.set(v.id, []);
			this.incident.set(v.id, []);
			this.degreeMap.set(v.id, 0);
			this.outDegreeMap.set(v.id, 0);
			this.inDegreeMap.set(v.id, 0);
		});
		const validEdges = [];
		for (const e of doc.edges) {
			if (!this.vertexById.has(e.source) || !this.vertexById.has(e.target)) continue;
			validEdges.push(e);
			this.edgeById.set(e.id, e);
			const w = e.weight ?? DEFAULT_WEIGHT;
			this.incident.get(e.source).push(e.id);
			if (e.target !== e.source) this.incident.get(e.target).push(e.id);
			this.adj.get(e.source).push({
				to: e.target,
				edgeId: e.id,
				weight: w,
				forward: true
			});
			this.adj.get(e.target).push({
				to: e.source,
				edgeId: e.id,
				weight: w,
				forward: false
			});
			this.out.get(e.source).push({
				to: e.target,
				edgeId: e.id,
				weight: w,
				forward: true
			});
			this.inc.get(e.target).push({
				to: e.source,
				edgeId: e.id,
				weight: w,
				forward: false
			});
			this.degreeMap.set(e.source, this.degreeMap.get(e.source) + 1);
			this.degreeMap.set(e.target, this.degreeMap.get(e.target) + 1);
			this.outDegreeMap.set(e.source, this.outDegreeMap.get(e.source) + 1);
			this.inDegreeMap.set(e.target, this.inDegreeMap.get(e.target) + 1);
			const key = this.pairKey(e.source, e.target);
			const bucket = this.pairKeys.get(key);
			if (bucket) bucket.push(e.id);
			else this.pairKeys.set(key, [e.id]);
		}
		this.edges = validEdges;
	}
	get order() {
		return this.vertices.length;
	}
	get size() {
		return this.edges.length;
	}
	get vertexIds() {
		return this.vertices.map((v) => v.id);
	}
	get edgeIds() {
		return this.edges.map((e) => e.id);
	}
	hasVertex(id) {
		return this.vertexById.has(id);
	}
	vertex(id) {
		return this.vertexById.get(id);
	}
	edge(id) {
		return this.edgeById.get(id);
	}
	/** Stable 0-based position of a vertex, used for matrix rows and columns. */
	index(id) {
		return this.indexById.get(id) ?? -1;
	}
	label(id) {
		return this.vertexById.get(id)?.label ?? id;
	}
	labels(ids) {
		return ids.map((id) => this.label(id));
	}
	weight(id) {
		const e = this.edgeById.get(id);
		if (!e) return DEFAULT_WEIGHT;
		return this.weighted ? e.weight ?? DEFAULT_WEIGHT : DEFAULT_WEIGHT;
	}
	/** Neighbours ignoring edge direction. */
	neighbors(id) {
		return this.adj.get(id) ?? [];
	}
	/** Neighbours reachable in one step, honouring direction when directed. */
	successors(id) {
		return this.directed ? this.out.get(id) ?? [] : this.neighbors(id);
	}
	/** Neighbours that reach this vertex in one step. */
	predecessors(id) {
		return this.directed ? this.inc.get(id) ?? [] : this.neighbors(id);
	}
	incidentEdges(id) {
		return this.incident.get(id) ?? [];
	}
	/** Undirected degree; a self-loop counts twice. */
	degree(id) {
		return this.degreeMap.get(id) ?? 0;
	}
	outDegree(id) {
		return this.outDegreeMap.get(id) ?? 0;
	}
	inDegree(id) {
		return this.inDegreeMap.get(id) ?? 0;
	}
	degreeSequence() {
		return this.vertices.map((v) => this.degree(v.id)).sort((a, b) => b - a);
	}
	outDegreeSequence() {
		return this.vertices.map((v) => this.outDegree(v.id)).sort((a, b) => b - a);
	}
	inDegreeSequence() {
		return this.vertices.map((v) => this.inDegree(v.id)).sort((a, b) => b - a);
	}
	pairKey(a, b) {
		if (this.directed) return `${a} ${b}`;
		return a <= b ? `${a} ${b}` : `${b} ${a}`;
	}
	/** All edges joining a and b (respecting direction when directed). */
	edgesBetween(a, b) {
		return this.pairKeys.get(this.pairKey(a, b)) ?? [];
	}
	findEdge(a, b) {
		return this.edgesBetween(a, b)[0];
	}
	hasEdge(a, b) {
		return this.edgesBetween(a, b).length > 0;
	}
	/** Edge ids for a walk given as a vertex sequence; skips missing links. */
	edgesAlong(path) {
		const ids = [];
		for (let i = 0; i + 1 < path.length; i++) {
			const id = this.findEdge(path[i], path[i + 1]);
			if (id) ids.push(id);
		}
		return ids;
	}
	selfLoops() {
		return this.edges.filter((e) => e.source === e.target).map((e) => e.id);
	}
	/** Groups of parallel edges with more than one member. */
	parallelEdgeGroups() {
		const groups = [];
		for (const ids of this.pairKeys.values()) if (ids.length > 1) groups.push(ids);
		return groups;
	}
	isSimple() {
		return this.selfLoops().length === 0 && this.parallelEdgeGroups().length === 0;
	}
	/**
	* A key that changes exactly when the mathematics of the graph changes.
	* Vertex positions and labels are deliberately excluded, so dragging a
	* vertex never invalidates a cached analysis.
	*/
	structureKey() {
		if (this.structureKeyCache !== null) return this.structureKeyCache;
		const verts = this.vertices.map((v) => v.id).slice().sort();
		const idx = new Map(verts.map((id, i) => [id, i]));
		const edges = this.edges.map((e) => {
			const a = idx.get(e.source);
			const b = idx.get(e.target);
			const w = this.weighted ? e.weight ?? DEFAULT_WEIGHT : 1;
			return this.directed || a <= b ? `${a}>${b}:${w}` : `${b}>${a}:${w}`;
		}).sort();
		const mode = `${this.directed ? "D" : "U"}${this.weighted ? "W" : ""}`;
		this.structureKeyCache = `${mode}|${verts.join(",")}|${edges.join(",")}`;
		return this.structureKeyCache;
	}
	/**
	* The structure key plus the labels. Analyses that put labels into prose are
	* cached on this; anything purely numeric can use {@link structureKey}.
	* Positions are excluded from both, so dragging never invalidates anything.
	*/
	displayKey() {
		if (this.displayKeyCache !== null) return this.displayKeyCache;
		const labels = this.vertices.map((v) => `${v.id}=${v.label}`).join("");
		this.displayKeyCache = `${this.structureKey()}#${labels}`;
		return this.displayKeyCache;
	}
	toDocument() {
		return {
			vertices: this.vertices.map((v) => ({ ...v })),
			edges: this.edges.map((e) => ({ ...e })),
			directed: this.directed,
			weighted: this.weighted
		};
	}
};
//#endregion
//#region src/graph/properties/traversal.ts
/**
* Connected components ignoring direction (i.e. weakly connected components
* for a digraph). Vertices keep document order inside each component, and
* components are ordered by their first vertex.
*/
var connectedComponents = (graph, allowed) => {
	const seen = /* @__PURE__ */ new Set();
	const components = [];
	for (const id of graph.vertexIds) {
		if (allowed && !allowed.has(id)) continue;
		if (seen.has(id)) continue;
		const component = [];
		const stack = [id];
		seen.add(id);
		while (stack.length) {
			const v = stack.pop();
			component.push(v);
			for (const n of graph.neighbors(v)) {
				if (allowed && !allowed.has(n.to)) continue;
				if (seen.has(n.to)) continue;
				seen.add(n.to);
				stack.push(n.to);
			}
		}
		component.sort((a, b) => graph.index(a) - graph.index(b));
		components.push(component);
	}
	return components;
};
/** Minimal binary heap keyed by number; used by Dijkstra and Prim. */
var MinHeap = class {
	items = [];
	get size() {
		return this.items.length;
	}
	push(key, value) {
		this.items.push({
			key,
			value
		});
		let i = this.items.length - 1;
		while (i > 0) {
			const p = i - 1 >> 1;
			if (this.items[p].key <= this.items[i].key) break;
			const tmp = this.items[p];
			this.items[p] = this.items[i];
			this.items[i] = tmp;
			i = p;
		}
	}
	pop() {
		if (this.items.length === 0) return void 0;
		const top = this.items[0];
		const last = this.items.pop();
		if (this.items.length) {
			this.items[0] = last;
			let i = 0;
			for (;;) {
				const l = 2 * i + 1;
				const r = l + 1;
				let m = i;
				if (l < this.items.length && this.items[l].key < this.items[m].key) m = l;
				if (r < this.items.length && this.items[r].key < this.items[m].key) m = r;
				if (m === i) break;
				const tmp = this.items[m];
				this.items[m] = this.items[i];
				this.items[i] = tmp;
				i = m;
			}
		}
		return top;
	}
};
/** Search nodes a maximum-clique branch and bound may visit before giving up. */
var CLIQUE_STEP_BUDGET = 4e5;
/** How many vertex labels an explanation lists before it just gives a count. */
var MAX_NAMED = 8;
var popcount32 = (value) => {
	let x = value | 0;
	x = x - (x >>> 1 & 1431655765);
	x = (x & 858993459) + (x >>> 2 & 858993459);
	x = x + (x >>> 4) & 252645135;
	return Math.imul(x, 16843009) >>> 24;
};
/**
* Adjacency (or complement adjacency) as bitsets. Self-loops are dropped and
* parallel edges collapse, which is exactly the clique convention.
*/
var buildBitsets = (g, complement) => {
	const ids = g.vertexIds;
	const n = ids.length;
	const words = Math.max(1, n + 31 >> 5);
	const rows = new Uint32Array(n * words);
	const index = /* @__PURE__ */ new Map();
	ids.forEach((id, i) => index.set(id, i));
	for (const e of g.edges) {
		const a = index.get(e.source);
		const b = index.get(e.target);
		if (a === void 0 || b === void 0 || a === b) continue;
		rows[a * words + (b >> 5)] |= 1 << (b & 31);
		rows[b * words + (a >> 5)] |= 1 << (a & 31);
	}
	if (complement) {
		const tail = n % 32 === 0 ? 4294967295 : (1 << n % 32) - 1;
		for (let i = 0; i < n; i++) {
			const base = i * words;
			for (let w = 0; w < words; w++) rows[base + w] = ~rows[base + w];
			rows[base + words - 1] &= tail;
			rows[base + (i >> 5)] &= ~(1 << (i & 31));
		}
	}
	return {
		n,
		words,
		rows,
		ids
	};
};
/**
* Tomita's MCQ. At every node the candidate set is greedily coloured; a
* candidate whose colour number cannot lift the current clique above the
* incumbent prunes the rest of the branch, because a k-coloured set contains no
* clique larger than k.
*/
var searchMaximumClique = (bs, budget) => {
	const { n, words, rows } = bs;
	let best = [];
	let complete = true;
	let steps = 0;
	const chosen = [];
	const colourStore = [];
	const expand = (candidates, depth) => {
		if (!complete) return;
		if (++steps > budget) {
			complete = false;
			return;
		}
		let store = colourStore[depth];
		if (store === void 0) {
			store = new Uint32Array(n * words);
			colourStore[depth] = store;
		} else store.fill(0);
		const buckets = [];
		for (const v of candidates) {
			const base = v * words;
			let c = 0;
			for (; c < buckets.length; c++) {
				let clash = 0;
				const cb = c * words;
				for (let w = 0; w < words; w++) clash |= store[cb + w] & rows[base + w];
				if (clash === 0) break;
			}
			if (c === buckets.length) buckets.push([]);
			store[c * words + (v >> 5)] |= 1 << (v & 31);
			buckets[c].push(v);
		}
		const order = [];
		const colours = [];
		for (let c = 0; c < buckets.length; c++) for (const v of buckets[c]) {
			order.push(v);
			colours.push(c + 1);
		}
		for (let i = order.length - 1; i >= 0; i--) {
			if (!complete) return;
			if (chosen.length + colours[i] <= best.length) return;
			const v = order[i];
			const base = v * words;
			const next = [];
			for (let j = 0; j < i; j++) {
				const u = order[j];
				if ((rows[base + (u >> 5)] >>> (u & 31) & 1) === 1) next.push(u);
			}
			chosen.push(v);
			if (next.length === 0) {
				if (chosen.length > best.length) best = chosen.slice();
			} else expand(next, depth + 1);
			chosen.pop();
		}
	};
	const degree = new Array(n).fill(0);
	for (let v = 0; v < n; v++) {
		const base = v * words;
		let d = 0;
		for (let w = 0; w < words; w++) d += popcount32(rows[base + w]);
		degree[v] = d;
	}
	const start = Array.from({ length: n }, (_, i) => i).sort((a, b) => degree[b] - degree[a] || a - b);
	if (n > 0) expand(start, 0);
	return {
		clique: best.slice().sort((a, b) => a - b),
		complete
	};
};
/** Distinct neighbours in document order, self-loops dropped. */
var simpleAdjacency$1 = (g) => {
	const adj = /* @__PURE__ */ new Map();
	for (const id of g.vertexIds) {
		const set = /* @__PURE__ */ new Set();
		for (const inc of g.neighbors(id)) if (inc.to !== id) set.add(inc.to);
		adj.set(id, [...set].sort((a, b) => g.index(a) - g.index(b)));
	}
	return adj;
};
/**
* A clique found by always extending with the highest-degree vertex still
* adjacent to everything chosen. Deterministic, O(V + E), and always a genuine
* clique — so its size is always a valid lower bound on the clique number.
*/
var greedyClique = (g) => {
	const adj = simpleAdjacency$1(g);
	if (g.order === 0) return [];
	const degree = (id) => (adj.get(id) ?? []).length;
	const byDegree = (a, b) => degree(b) - degree(a) || g.index(a) - g.index(b);
	const first = g.vertexIds.slice().sort(byDegree)[0];
	const clique = [first];
	let candidates = new Set(adj.get(first) ?? []);
	while (candidates.size > 0) {
		const next = [...candidates].sort(byDegree)[0];
		clique.push(next);
		const shared = /* @__PURE__ */ new Set();
		for (const u of adj.get(next) ?? []) if (candidates.has(u)) shared.add(u);
		candidates = shared;
	}
	return clique.sort((a, b) => g.index(a) - g.index(b));
};
var CONVENTION = "Cliques and independent sets are read off the underlying simple undirected graph: edge directions are ignored, parallel edges count once, and self-loops are ignored — a vertex with a self-loop can still belong to a clique or an independent set.";
var nameList = (g, ids) => ids.length <= MAX_NAMED ? g.labels(ids).join(", ") : `${g.labels(ids.slice(0, MAX_NAMED)).join(", ")}, … (${ids.length} in total)`;
var overLimitNote = (g, what) => `This graph has ${g.order} vertices, and Graphualize runs the exact ${what} search only up to 46, because the search is exponential in the worst case.`;
var BUDGET_NOTE = "The exhaustive search hit its step budget before it could finish, so this is the best set found, not a proven maximum.";
/**
* The clique number, with a witness. Exact below the vertex limit and inside
* the step budget; a `lower-bound` otherwise, never a claimed maximum.
*/
/**
* One-entry memo. `chromaticNumber` uses the clique number as its lower bound,
* so rendering the hard section would otherwise run this branch and bound twice
* for the same graph.
*/
var cliqueMemo = null;
var maximumClique = (g) => {
	const key = g.structureKey();
	if (cliqueMemo?.key === key) return cliqueMemo.value;
	const value = computeMaximumClique(g);
	cliqueMemo = {
		key,
		value
	};
	return value;
};
var computeMaximumClique = (g) => {
	const n = g.order;
	if (n === 0) return {
		value: [],
		display: "0",
		status: "neutral",
		exactness: "exact",
		explanation: "An empty graph has no vertices, so its largest clique is empty."
	};
	if (n > 46) {
		const clique = greedyClique(g);
		return {
			value: clique,
			display: `≥ ${clique.length}`,
			status: "warning",
			exactness: "lower-bound",
			explanation: `${overLimitNote(g, "maximum clique")} The greedy clique shown has ${clique.length} ${clique.length === 1 ? "vertex" : "vertices"}, so the clique number is at least ${clique.length} — it may well be larger.`,
			detail: `Greedy clique: ${nameList(g, clique)}. ${CONVENTION}`,
			witness: {
				type: "vertices",
				vertexIds: clique,
				caption: `Clique on ${clique.length} ${clique.length === 1 ? "vertex" : "vertices"} (lower bound)`
			}
		};
	}
	const bs = buildBitsets(g, false);
	const { clique, complete } = searchMaximumClique(bs, CLIQUE_STEP_BUDGET);
	const vertexIds = clique.map((i) => bs.ids[i]);
	const size = vertexIds.length;
	if (!complete) return {
		value: vertexIds,
		display: `≥ ${size}`,
		status: "warning",
		exactness: "lower-bound",
		explanation: `${BUDGET_NOTE} The clique shown has ${size} vertices, so the clique number is at least ${size}.`,
		detail: `Clique: ${nameList(g, vertexIds)}. ${CONVENTION}`,
		witness: {
			type: "vertices",
			vertexIds,
			caption: `Clique on ${size} vertices (lower bound)`
		}
	};
	return {
		value: vertexIds,
		display: String(size),
		status: "neutral",
		exactness: "exact",
		explanation: `The largest set of pairwise adjacent vertices has ${size} ${size === 1 ? "member" : "members"}: ${nameList(g, vertexIds)}. A branch-and-bound search checked the whole graph, so no larger clique exists.`,
		detail: CONVENTION,
		witness: {
			type: "vertices",
			vertexIds,
			caption: `Maximum clique on ${size} ${size === 1 ? "vertex" : "vertices"}`
		}
	};
};
/**
* Total search nodes across all k-colourability tests for one graph. Budget
* exhaustion is not a failure: it downgrades the answer to an interval.
*/
var CHROMATIC_STEP_BUDGET = 4e5;
var ORDERING_NAMES = {
	document: "document order",
	"largest-first": "largest first",
	"smallest-last": "smallest last",
	dsatur: "DSATUR"
};
/** Tried in this order, so ties in colour count prefer the stronger ordering. */
var ORDERINGS = [
	"dsatur",
	"smallest-last",
	"largest-first",
	"document"
];
/** Distinct neighbours in document order, self-loops dropped. */
var simpleAdjacency = (g) => {
	const adj = /* @__PURE__ */ new Map();
	for (const id of g.vertexIds) {
		const set = /* @__PURE__ */ new Set();
		for (const inc of g.neighbors(id)) if (inc.to !== id) set.add(inc.to);
		adj.set(id, [...set].sort((a, b) => g.index(a) - g.index(b)));
	}
	return adj;
};
/**
* Degeneracy order: strip a vertex of least remaining degree over and over,
* then colour in the reverse of the removal order. Ties by document index, so
* the order is deterministic.
*
* The selection runs off a lazy-deletion min-heap keyed by
* `degree * n + index`, which encodes "least degree, then least index" in one
* number and keeps the whole ordering at O((V + E) log V) instead of the O(V^2)
* a rescan of the remaining vertices would cost.
*/
var smallestLastOrder = (g, adj) => {
	const ids = g.vertexIds;
	const n = ids.length;
	const degree = /* @__PURE__ */ new Map();
	for (const id of ids) degree.set(id, (adj.get(id) ?? []).length);
	const keyOf = (id) => degree.get(id) * n + g.index(id);
	const heap = new MinHeap();
	for (const id of ids) heap.push(keyOf(id), id);
	const removed = /* @__PURE__ */ new Set();
	const removal = [];
	while (removal.length < n) {
		const top = heap.pop();
		if (top === void 0) break;
		const v = top.value;
		if (removed.has(v) || top.key !== keyOf(v)) continue;
		removed.add(v);
		removal.push(v);
		for (const u of adj.get(v) ?? []) {
			if (removed.has(u)) continue;
			degree.set(u, degree.get(u) - 1);
			heap.push(keyOf(u), u);
		}
	}
	return removal.reverse();
};
var largestFirstOrder = (g, adj) => g.vertexIds.slice().sort((a, b) => (adj.get(b) ?? []).length - (adj.get(a) ?? []).length || g.index(a) - g.index(b));
/** Smallest colour index not used by an already-coloured neighbour. */
var smallestFreeColor = (neighbors, colors) => {
	const used = /* @__PURE__ */ new Set();
	for (const u of neighbors) {
		const c = colors[u];
		if (c !== void 0) used.add(c);
	}
	let c = 0;
	while (used.has(c)) c++;
	return c;
};
var colorInOrder = (order, adj, ordering) => {
	const colors = {};
	let count = 0;
	for (const v of order) {
		const c = smallestFreeColor(adj.get(v) ?? [], colors);
		colors[v] = c;
		if (c + 1 > count) count = c + 1;
	}
	return {
		colors,
		count,
		ordering
	};
};
/**
* DSATUR: always colour the uncoloured vertex whose neighbours already show the
* most distinct colours, breaking ties by degree and then by document index.
* The order is discovered as the colouring proceeds, so it cannot be produced
* up front like the other three.
*/
var dsaturColoring = (g, adj) => {
	const ids = g.vertexIds;
	const n = ids.length;
	const colors = {};
	if (n === 0) return {
		colors,
		count: 0,
		ordering: "dsatur"
	};
	const saturation = /* @__PURE__ */ new Map();
	const degree = /* @__PURE__ */ new Map();
	for (const id of ids) {
		saturation.set(id, /* @__PURE__ */ new Set());
		degree.set(id, (adj.get(id) ?? []).length);
	}
	/**
	* One number encoding "most saturated, then highest degree, then lowest
	* index", so the choice is a heap pop rather than a scan of every uncoloured
	* vertex. Exact in a double for any graph this side of 200,000 vertices, and
	* a graph past that would only lose the tie-break, never properness.
	*/
	const keyOf = (id) => (n - saturation.get(id).size) * n * n + (n - degree.get(id)) * n + g.index(id);
	const heap = new MinHeap();
	for (const id of ids) heap.push(keyOf(id), id);
	let count = 0;
	let colored = 0;
	while (colored < n) {
		const top = heap.pop();
		if (top === void 0) break;
		const v = top.value;
		if (colors[v] !== void 0 || top.key !== keyOf(v)) continue;
		const used = saturation.get(v);
		let c = 0;
		while (used.has(c)) c++;
		colors[v] = c;
		colored++;
		if (c + 1 > count) count = c + 1;
		for (const u of adj.get(v) ?? []) {
			if (colors[u] !== void 0) continue;
			const sat = saturation.get(u);
			if (sat.has(c)) continue;
			sat.add(c);
			heap.push(keyOf(u), u);
		}
	}
	return {
		colors,
		count,
		ordering: "dsatur"
	};
};
/**
* Greedy colouring in one of four orderings. The rule never changes — take the
* smallest colour no coloured neighbour uses — so the ordering is the whole
* story. Deterministic for a given document.
*
* Self-loops are skipped, which means a graph with a self-loop gets a colouring
* back that is *not* proper; {@link chromaticNumber} handles that case up front.
*/
var greedyColoring = (g, ordering = "dsatur") => {
	const adj = simpleAdjacency(g);
	if (ordering === "dsatur") return dsaturColoring(g, adj);
	if (ordering === "largest-first") return colorInOrder(largestFirstOrder(g, adj), adj, ordering);
	if (ordering === "smallest-last") return colorInOrder(smallestLastOrder(g, adj), adj, ordering);
	return colorInOrder(g.vertexIds, adj, ordering);
};
/**
* DSATUR-style branch and bound for "can this graph be coloured with k
* colours?".
*
* Two things make it fast enough to be worth running:
*  - Colour permutation symmetry is broken by only ever allowing a vertex the
*    colours already in use plus one new one.
*  - A known clique is pre-coloured with distinct colours, which fixes a large
*    part of the search up front for free.
*/
var tryKColoring = (adj, degree, n, k, seed, budget) => {
	if (k <= 0) return {
		colors: n === 0 ? /* @__PURE__ */ new Int32Array(0) : null,
		exhausted: false,
		steps: 0
	};
	if (seed.length > k) return {
		colors: null,
		exhausted: false,
		steps: 0
	};
	const colors = new Int32Array(n).fill(-1);
	const counts = new Int32Array(n * k);
	const saturation = new Int32Array(n);
	let steps = 0;
	let exhausted = false;
	const assign = (v, c) => {
		colors[v] = c;
		for (const u of adj[v]) if (counts[u * k + c]++ === 0) saturation[u]++;
	};
	const unassign = (v, c) => {
		colors[v] = -1;
		for (const u of adj[v]) if (--counts[u * k + c] === 0) saturation[u]--;
	};
	const search = (colored, maxUsed) => {
		if (colored === n) return true;
		if (++steps > budget) {
			exhausted = true;
			return false;
		}
		let v = -1;
		for (let i = 0; i < n; i++) {
			if (colors[i] !== -1) continue;
			if (v === -1 || saturation[i] > saturation[v] || saturation[i] === saturation[v] && degree[i] > degree[v]) v = i;
		}
		if (v === -1) return true;
		const limit = Math.min(k - 1, maxUsed + 1);
		for (let c = 0; c <= limit; c++) {
			if (counts[v * k + c] > 0) continue;
			assign(v, c);
			if (search(colored + 1, c > maxUsed ? c : maxUsed)) return true;
			unassign(v, c);
			if (exhausted) return false;
		}
		return false;
	};
	for (let i = 0; i < seed.length; i++) assign(seed[i], i);
	return {
		colors: search(seed.length, seed.length - 1) ? colors : null,
		exhausted,
		steps
	};
};
/** True when the graph can be 2-coloured; false means an odd cycle exists. */
var isBipartite = (g, adj) => {
	const side = /* @__PURE__ */ new Map();
	for (const start of g.vertexIds) {
		if (side.has(start)) continue;
		side.set(start, 0);
		const queue = [start];
		let head = 0;
		while (head < queue.length) {
			const v = queue[head++];
			const s = side.get(v);
			for (const u of adj.get(v) ?? []) {
				const existing = side.get(u);
				if (existing === void 0) {
					side.set(u, 1 - s);
					queue.push(u);
				} else if (existing === s) return false;
			}
		}
	}
	return true;
};
var plural = (n, one, many) => n === 1 ? one : many;
var buildResult = (value, display, status, explanation, detail, exact) => ({
	value,
	display,
	status,
	explanation,
	detail,
	exactness: exact ? "exact" : "bounded",
	witness: value.coloring ? {
		type: "coloring",
		colors: value.coloring.colors,
		count: value.coloring.count
	} : void 0
});
/**
* The chromatic number: exact when the graph is small enough to prove it,
* an honest interval otherwise.
*/
var chromaticNumber = (g) => {
	const n = g.order;
	if (g.selfLoops().length > 0) {
		const looped = [...new Set(g.edges.filter((e) => e.source === e.target).map((e) => e.source))];
		return {
			value: {
				lower: Infinity,
				upper: Infinity,
				exact: true,
				coloring: null,
				lowerReason: "a self-loop cannot be coloured"
			},
			display: "Undefined (self-loop)",
			status: "danger",
			exactness: "not-applicable",
			explanation: `${g.labels(looped).join(", ")} ${plural(looped.length, "has a self-loop", "have self-loops")}. A self-loop joins a vertex to itself, so that vertex would need a colour different from its own — no proper colouring exists, and the chromatic number is undefined.`,
			detail: "Delete the self-loop to colour the graph. Every other invariant on this panel that treats the graph as simple ignores self-loops instead; colouring cannot, because the loop is exactly what makes the graph uncolourable."
		};
	}
	if (n === 0) return buildResult({
		lower: 0,
		upper: 0,
		exact: true,
		coloring: {
			colors: {},
			count: 0,
			ordering: "document"
		},
		lowerReason: "there are no vertices to colour"
	}, "0", "neutral", "An empty graph has no vertices to colour, so its chromatic number is 0.", "", true);
	const adj = simpleAdjacency(g);
	const attempts = ORDERINGS.map((ordering) => greedyColoring(g, ordering));
	let best = attempts[0];
	for (const attempt of attempts) if (attempt.count < best.count) best = attempt;
	const upper = best.count;
	const greedyDetail = `Greedy colour counts — ${ORDERINGS.map((o, i) => `${ORDERING_NAMES[o]}: ${attempts[i].count}`).join(", ")}.`;
	if (g.size === 0) return buildResult({
		lower: 1,
		upper: 1,
		exact: true,
		coloring: best,
		lowerReason: "the graph has at least one vertex"
	}, "1", "neutral", `This graph has no edges, so one colour is enough for all ${n} ${plural(n, "vertex", "vertices")}, and one colour is needed because there is at least one vertex.`, greedyDetail, true);
	let lower = 2;
	let lowerReason = "the graph has an edge, whose two ends need different colours";
	if (!isBipartite(g, adj)) {
		lower = 3;
		lowerReason = "the graph contains an odd cycle, which cannot be 2-coloured";
	}
	const clique = maximumClique(g).value ?? [];
	if (clique.length >= 3 && clique.length >= lower) {
		lower = clique.length;
		lowerReason = clique.length === 3 ? "the graph contains a triangle" : `the graph contains a clique on ${clique.length} vertices`;
	}
	const cliqueNote = clique.length >= 3 ? ` The largest clique found has ${clique.length} vertices: ${g.labels(clique).join(", ")}.` : "";
	if (lower === upper) return buildResult({
		lower,
		upper,
		exact: true,
		coloring: best,
		lowerReason
	}, String(upper), "neutral", `Greedy found a ${upper}-colouring, and ${lowerReason}, so ${upper} colours are both enough and necessary.`, `${greedyDetail}${cliqueNote}`, true);
	if (n > 24) return buildResult({
		lower,
		upper,
		exact: false,
		coloring: best,
		lowerReason
	}, `${lower}-${upper}`, "warning", `Exact computation is disabled above 24 vertices. Greedy found a ${upper}-colouring, and ${lowerReason}, so the chromatic number is between ${lower} and ${upper}.`, `${greedyDetail}${cliqueNote} Deciding the chromatic number exactly is NP-hard; this graph has ${n} vertices, which is past the point where the search finishes quickly enough to run on every edit.`, false);
	const ids = g.vertexIds;
	const index = new Map(ids.map((id, i) => [id, i]));
	const adjIdx = ids.map((id) => (adj.get(id) ?? []).map((u) => index.get(u)));
	const degree = adjIdx.map((row) => row.length);
	const seed = clique.map((id) => index.get(id));
	let budget = CHROMATIC_STEP_BUDGET;
	let proved = lower;
	const outOfBudget = () => buildResult({
		lower: proved,
		upper,
		exact: false,
		coloring: best,
		lowerReason
	}, `${proved}-${upper}`, "warning", `The exact search ran out of its step budget of ${CHROMATIC_STEP_BUDGET} steps. Greedy found a ${upper}-colouring, and ${lowerReason}, so the chromatic number is between ${proved} and ${upper}.`, `${greedyDetail}${cliqueNote} Deciding the chromatic number exactly is NP-hard, and this graph is one of the cases where the search does not finish inside the budget.`, false);
	for (let k = lower; k < upper; k++) {
		const attempt = tryKColoring(adjIdx, degree, n, k, seed, budget);
		budget -= attempt.steps;
		if (attempt.colors) {
			const colors = {};
			for (let i = 0; i < n; i++) colors[ids[i]] = attempt.colors[i];
			const exactColoring = {
				colors,
				count: new Set(Object.values(colors)).size,
				ordering: "dsatur"
			};
			const why = k === lower ? `and ${lowerReason}, so it cannot be done with fewer` : `and the search proved that ${k - 1} colours are not enough`;
			return buildResult({
				lower: k,
				upper: k,
				exact: true,
				coloring: exactColoring,
				lowerReason
			}, String(k), "neutral", `An exhaustive search found a ${k}-colouring, ${why}. The chromatic number is exactly ${k}.`, `${greedyDetail}${cliqueNote}`, true);
		}
		if (attempt.exhausted) return outOfBudget();
		proved = k + 1;
		lowerReason = `an exhaustive search showed the graph cannot be coloured with ${k} colours`;
		if (budget <= 0) return outOfBudget();
	}
	return buildResult({
		lower: upper,
		upper,
		exact: true,
		coloring: best,
		lowerReason
	}, String(upper), "neutral", `An exhaustive search ruled out every colouring with fewer than ${upper} colours, and greedy found a ${upper}-colouring, so the chromatic number is exactly ${upper}.`, `${greedyDetail}${cliqueNote}`, true);
};
//#endregion
//#region src/graph/properties/cycles.ts
var nonIsolated = (graph) => graph.vertexIds.filter((id) => graph.degree(id) > 0);
/** Hierholzer's algorithm over the vertices that actually carry edges. */
var hierholzer = (graph, start) => {
	const used = /* @__PURE__ */ new Set();
	const pointer = /* @__PURE__ */ new Map();
	const lists = /* @__PURE__ */ new Map();
	for (const id of graph.vertexIds) {
		lists.set(id, graph.successors(id));
		pointer.set(id, 0);
	}
	const stackV = [start];
	const stackE = [null];
	const circuitV = [];
	const circuitE = [];
	while (stackV.length) {
		const v = stackV[stackV.length - 1];
		const list = lists.get(v);
		let i = pointer.get(v);
		while (i < list.length && used.has(list[i].edgeId)) i += 1;
		pointer.set(v, i);
		if (i === list.length) {
			circuitV.push(v);
			const e = stackE.pop();
			stackV.pop();
			if (e) circuitE.push(e);
			continue;
		}
		const n = list[i];
		used.add(n.edgeId);
		pointer.set(v, i + 1);
		stackV.push(n.to);
		stackE.push(n.edgeId);
	}
	if (used.size !== graph.size) return null;
	circuitV.reverse();
	circuitE.reverse();
	return {
		vertexIds: circuitV,
		edgeIds: circuitE
	};
};
var analyzeEulerian = (graph) => {
	const active = nonIsolated(graph);
	const empty = {
		hasCircuit: false,
		hasTrail: false,
		walk: null,
		oddVertices: [],
		unbalanced: [],
		reason: "The graph has no edges."
	};
	if (graph.size === 0) {
		if (graph.order === 0) return empty;
		return {
			...empty,
			hasCircuit: true,
			hasTrail: true,
			reason: "A graph with no edges has a trivial Eulerian circuit."
		};
	}
	const components = connectedComponents(graph, new Set(active));
	if (components.length > 1) return {
		hasCircuit: false,
		hasTrail: false,
		walk: null,
		oddVertices: [],
		unbalanced: [],
		reason: `The edges are spread over ${components.length} separate components, so no single walk can use them all.`
	};
	if (graph.directed) {
		const unbalanced = active.map((id) => ({
			id,
			delta: graph.outDegree(id) - graph.inDegree(id)
		})).filter((entry) => entry.delta !== 0);
		const positives = unbalanced.filter((entry) => entry.delta > 0);
		const negatives = unbalanced.filter((entry) => entry.delta < 0);
		const balanced = unbalanced.length === 0;
		const trailShape = positives.length === 1 && negatives.length === 1 && positives[0].delta === 1 && negatives[0].delta === -1;
		if (balanced) {
			const walk = hierholzer(graph, active[0]);
			return {
				hasCircuit: walk !== null,
				hasTrail: walk !== null,
				walk,
				oddVertices: [],
				unbalanced: [],
				reason: walk ? "Every vertex has equal in-degree and out-degree, and the edges form one strongly connected block." : "In-degrees and out-degrees balance, but the arcs are not strongly connected."
			};
		}
		if (trailShape) {
			const walk = hierholzer(graph, positives[0].id);
			return {
				hasCircuit: false,
				hasTrail: walk !== null,
				walk,
				oddVertices: [],
				unbalanced,
				reason: `${graph.label(positives[0].id)} has one more outgoing arc than incoming, and ${graph.label(negatives[0].id)} one more incoming than outgoing, so an Eulerian trail can start and end there.`
			};
		}
		return {
			hasCircuit: false,
			hasTrail: false,
			walk: null,
			oddVertices: [],
			unbalanced,
			reason: `${unbalanced.length} vertices have unequal in-degree and out-degree. An Eulerian circuit needs every vertex balanced.`
		};
	}
	const oddVertices = active.filter((id) => graph.degree(id) % 2 === 1);
	if (oddVertices.length === 0) return {
		hasCircuit: true,
		hasTrail: true,
		walk: hierholzer(graph, active[0]),
		oddVertices: [],
		unbalanced: [],
		reason: "Every vertex has even degree and all edges lie in one component."
	};
	if (oddVertices.length === 2) return {
		hasCircuit: false,
		hasTrail: true,
		walk: hierholzer(graph, oddVertices[0]),
		oddVertices,
		unbalanced: [],
		reason: `Exactly two vertices have odd degree (${graph.labels(oddVertices).join(" and ")}), so a trail exists between them but no closed circuit.`
	};
	return {
		hasCircuit: false,
		hasTrail: false,
		walk: null,
		oddVertices,
		unbalanced: [],
		reason: `${oddVertices.length} vertices have odd degree. An Eulerian trail allows at most two.`
	};
};
//#endregion
//#region src/graph/properties/distance.ts
var hasNegativeWeights = (graph) => graph.weighted && graph.edges.some((e) => (e.weight ?? 1) < 0);
//#endregion
//#region src/graph/properties/structure.ts
/**
* Two-colours the graph by BFS. On failure it returns an actual odd cycle,
* built from the two BFS tree paths to the conflicting edge, so the inspector
* can show *why* the graph is not bipartite rather than just saying "no".
*/
var analyzeBipartite = (graph) => {
	const loop = graph.selfLoops()[0];
	if (loop) return {
		isBipartite: false,
		partition: null,
		oddCycle: {
			vertexIds: [graph.edge(loop).source],
			edgeIds: [loop]
		}
	};
	const color = /* @__PURE__ */ new Map();
	const parent = /* @__PURE__ */ new Map();
	const parentEdge = /* @__PURE__ */ new Map();
	const depth = /* @__PURE__ */ new Map();
	for (const root of graph.vertexIds) {
		if (color.has(root)) continue;
		color.set(root, 0);
		depth.set(root, 0);
		const queue = [root];
		let head = 0;
		while (head < queue.length) {
			const v = queue[head++];
			for (const n of graph.neighbors(v)) {
				if (!color.has(n.to)) {
					color.set(n.to, 1 - color.get(v));
					depth.set(n.to, depth.get(v) + 1);
					parent.set(n.to, v);
					parentEdge.set(n.to, n.edgeId);
					queue.push(n.to);
					continue;
				}
				if (color.get(n.to) !== color.get(v)) continue;
				let a = v;
				let b = n.to;
				const pathA = [a];
				const pathB = [b];
				const edgesA = [];
				const edgesB = [];
				while (depth.get(a) > depth.get(b)) {
					edgesA.push(parentEdge.get(a));
					a = parent.get(a);
					pathA.push(a);
				}
				while (depth.get(b) > depth.get(a)) {
					edgesB.push(parentEdge.get(b));
					b = parent.get(b);
					pathB.push(b);
				}
				while (a !== b) {
					edgesA.push(parentEdge.get(a));
					a = parent.get(a);
					pathA.push(a);
					edgesB.push(parentEdge.get(b));
					b = parent.get(b);
					pathB.push(b);
				}
				pathB.pop();
				return {
					isBipartite: false,
					partition: null,
					oddCycle: {
						vertexIds: [...pathA, ...pathB.reverse()],
						edgeIds: [
							...edgesA,
							...edgesB.reverse(),
							n.edgeId
						]
					}
				};
			}
		}
	}
	const left = [];
	const right = [];
	for (const id of graph.vertexIds) (color.get(id) === 0 ? left : right).push(id);
	return {
		isBipartite: true,
		partition: [left, right],
		oddCycle: null
	};
};
//#endregion
//#region src/graph/properties/connectivity.ts
/**
* Iterative Hopcroft-Tarjan. Tracks the *edge* used to enter a vertex rather
* than the parent vertex, which is what makes parallel edges behave correctly:
* a doubled edge is never a bridge.
*/
var biconnectivity = (graph) => {
	const disc = /* @__PURE__ */ new Map();
	const low = /* @__PURE__ */ new Map();
	const bridges = [];
	const articulation = /* @__PURE__ */ new Set();
	const blocks = [];
	const edgeStack = [];
	let timer = 0;
	for (const root of graph.vertexIds) {
		if (disc.has(root)) continue;
		disc.set(root, timer);
		low.set(root, timer);
		timer += 1;
		const stack = [{
			v: root,
			inEdge: null,
			neighbors: graph.neighbors(root),
			i: 0,
			children: 0
		}];
		while (stack.length) {
			const frame = stack[stack.length - 1];
			if (frame.i < frame.neighbors.length) {
				const n = frame.neighbors[frame.i++];
				if (n.edgeId === frame.inEdge) continue;
				if (n.to === frame.v) continue;
				if (disc.has(n.to)) {
					if (disc.get(n.to) < disc.get(frame.v)) {
						edgeStack.push(n.edgeId);
						low.set(frame.v, Math.min(low.get(frame.v), disc.get(n.to)));
					}
					continue;
				}
				edgeStack.push(n.edgeId);
				frame.children += 1;
				disc.set(n.to, timer);
				low.set(n.to, timer);
				timer += 1;
				stack.push({
					v: n.to,
					inEdge: n.edgeId,
					neighbors: graph.neighbors(n.to),
					i: 0,
					children: 0
				});
				continue;
			}
			stack.pop();
			const parentFrame = stack[stack.length - 1];
			if (!parentFrame) break;
			const parent = parentFrame.v;
			const child = frame.v;
			low.set(parent, Math.min(low.get(parent), low.get(child)));
			if (low.get(child) > disc.get(parent)) bridges.push(frame.inEdge);
			const isRoot = stack.length === 1 && parentFrame.v === root;
			if (isRoot && parentFrame.children > 1 || !isRoot && low.get(child) >= disc.get(parent)) articulation.add(parent);
			if (low.get(child) >= disc.get(parent)) {
				const block = [];
				for (;;) {
					const top = edgeStack.pop();
					if (top === void 0) break;
					block.push(top);
					if (top === frame.inEdge) break;
				}
				if (block.length) blocks.push(block);
			}
		}
		if (edgeStack.length) blocks.push(edgeStack.splice(0, edgeStack.length));
	}
	const order = new Map(graph.edgeIds.map((id, i) => [id, i]));
	bridges.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
	return {
		bridges,
		articulationPoints: [...articulation].sort((a, b) => graph.index(a) - graph.index(b)),
		blocks
	};
};
var simplify = (vertices, rawEdges) => {
	const adj = /* @__PURE__ */ new Map();
	for (const v of vertices) adj.set(v, /* @__PURE__ */ new Set());
	const edges = [];
	for (const [a, b] of rawEdges) {
		if (a === b) continue;
		if (adj.get(a)?.has(b)) continue;
		adj.get(a).add(b);
		adj.get(b).add(a);
		edges.push([a, b]);
	}
	return {
		vertices,
		edges,
		adj
	};
};
var edgeKey = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
var findCycleIn = (g) => {
	const parent = /* @__PURE__ */ new Map();
	const seen = /* @__PURE__ */ new Set();
	for (const root of g.vertices) {
		if (seen.has(root)) continue;
		seen.add(root);
		const stack = [root];
		while (stack.length) {
			const v = stack.pop();
			for (const u of g.adj.get(v)) {
				if (u === parent.get(v)) continue;
				if (seen.has(u)) {
					const ancestors = /* @__PURE__ */ new Set();
					let cursor = v;
					while (cursor !== void 0) {
						ancestors.add(cursor);
						cursor = parent.get(cursor);
					}
					let other = u;
					const tail = [];
					while (other !== void 0 && !ancestors.has(other)) {
						tail.push(other);
						other = parent.get(other);
					}
					if (other === void 0) continue;
					const head = [];
					let walk = v;
					while (walk !== other) {
						head.push(walk);
						walk = parent.get(walk);
					}
					head.push(other);
					const cycle = [...head, ...tail.reverse()];
					if (cycle.length >= 3) return cycle;
					continue;
				}
				seen.add(u);
				parent.set(u, v);
				stack.push(u);
			}
		}
	}
	return null;
};
/**
* Demoucron's path-addition planarity test for a biconnected simple graph.
* Returns true when a planar embedding was constructed, false when some
* fragment had no admissible face (which is a genuine proof of non-planarity).
*/
var demoucron = (g) => {
	if (g.vertices.length <= 4) return true;
	const start = findCycleIn(g);
	if (!start) return true;
	const embeddedVertices = new Set(start);
	const embeddedEdges = /* @__PURE__ */ new Set();
	for (let i = 0; i < start.length; i++) embeddedEdges.add(edgeKey(start[i], start[(i + 1) % start.length]));
	let faces = [start.slice(), start.slice().reverse()];
	const remaining = () => g.edges.filter(([a, b]) => !embeddedEdges.has(edgeKey(a, b)));
	for (;;) {
		const rest = remaining();
		if (rest.length === 0) return true;
		const groupOf = /* @__PURE__ */ new Map();
		const find = (x) => {
			let r = x;
			while (groupOf.get(r) !== r) r = groupOf.get(r);
			let c = x;
			while (groupOf.get(c) !== r) {
				const nxt = groupOf.get(c);
				groupOf.set(c, r);
				c = nxt;
			}
			return r;
		};
		rest.forEach((_, i) => groupOf.set(i, i));
		const byInnerVertex = /* @__PURE__ */ new Map();
		rest.forEach(([a, b], i) => {
			for (const v of [a, b]) {
				if (embeddedVertices.has(v)) continue;
				const bucket = byInnerVertex.get(v);
				if (bucket) bucket.push(i);
				else byInnerVertex.set(v, [i]);
			}
		});
		for (const bucket of byInnerVertex.values()) for (let i = 1; i < bucket.length; i++) {
			const ra = find(bucket[0]);
			const rb = find(bucket[i]);
			if (ra !== rb) groupOf.set(rb, ra);
		}
		const fragments = /* @__PURE__ */ new Map();
		rest.forEach((_, i) => {
			const root = find(i);
			const bucket = fragments.get(root);
			if (bucket) bucket.push(i);
			else fragments.set(root, [i]);
		});
		let chosen = null;
		let chosenCount = Infinity;
		for (const edgeIdxs of fragments.values()) {
			const contacts = /* @__PURE__ */ new Set();
			for (const i of edgeIdxs) {
				const [a, b] = rest[i];
				if (embeddedVertices.has(a)) contacts.add(a);
				if (embeddedVertices.has(b)) contacts.add(b);
			}
			let count = 0;
			let firstFace = null;
			let firstIndex = -1;
			faces.forEach((face, fi) => {
				const faceSet = new Set(face);
				for (const c of contacts) if (!faceSet.has(c)) return;
				count += 1;
				if (!firstFace) {
					firstFace = face;
					firstIndex = fi;
				}
			});
			if (count === 0) return false;
			if (count < chosenCount) {
				chosenCount = count;
				chosen = {
					edges: edgeIdxs,
					face: firstFace,
					faceIndex: firstIndex
				};
				if (count === 1) break;
			}
		}
		if (!chosen) return true;
		const fragAdj = /* @__PURE__ */ new Map();
		const touch = (v) => {
			if (!fragAdj.has(v)) fragAdj.set(v, []);
			return fragAdj.get(v);
		};
		for (const i of chosen.edges) {
			const [a, b] = rest[i];
			touch(a).push(b);
			touch(b).push(a);
		}
		const source = [...fragAdj.keys()].filter((v) => embeddedVertices.has(v))[0];
		const parent = /* @__PURE__ */ new Map();
		const queue = [source];
		const seen = /* @__PURE__ */ new Set([source]);
		let target = null;
		let head = 0;
		while (head < queue.length && target === null) {
			const v = queue[head++];
			if (v !== source && embeddedVertices.has(v)) continue;
			for (const u of fragAdj.get(v)) {
				if (seen.has(u)) continue;
				seen.add(u);
				parent.set(u, v);
				if (embeddedVertices.has(u)) {
					target = u;
					break;
				}
				queue.push(u);
			}
		}
		if (target === null) return true;
		const path = [target];
		let cursor = target;
		while (parent.has(cursor)) {
			cursor = parent.get(cursor);
			path.unshift(cursor);
		}
		for (let i = 0; i + 1 < path.length; i++) {
			embeddedEdges.add(edgeKey(path[i], path[i + 1]));
			embeddedVertices.add(path[i]);
			embeddedVertices.add(path[i + 1]);
		}
		const face = chosen.face;
		const u = path[0];
		const w = path[path.length - 1];
		const iu = face.indexOf(u);
		const iw = face.indexOf(w);
		if (iu === -1 || iw === -1) return true;
		const arc = (from, to) => {
			const out = [];
			let i = from;
			for (;;) {
				out.push(face[i]);
				if (i === to) break;
				i = (i + 1) % face.length;
			}
			return out;
		};
		const interior = path.slice(1, -1);
		const faceA = [...arc(iu, iw), ...interior.slice().reverse()];
		const faceB = [...arc(iw, iu), ...interior];
		faces = faces.filter((_, i) => i !== chosen.faceIndex);
		faces.push(faceA, faceB);
	}
};
/**
* Planarity with an honest answer. Cheap Euler-bound certificates settle most
* dense cases outright; everything else is decided by running Demoucron's
* path-addition algorithm on each biconnected block.
*/
var analyzePlanarity = (graph) => {
	const n = graph.order;
	if (n === 0) return {
		planar: true,
		reason: "The empty graph is planar.",
		method: "trivial"
	};
	if (n > 150) return {
		planar: null,
		reason: `Planarity testing is disabled above 150 vertices.`,
		method: "not-computed"
	};
	const simple = simplify(graph.vertexIds, graph.edges.map((e) => [e.source, e.target]));
	const m = simple.edges.length;
	if (n <= 4 || m <= 8) return {
		planar: true,
		reason: n <= 4 ? "Every graph on four or fewer vertices can be drawn without crossings." : "Every graph with at most 8 edges is planar; the smallest obstructions K5 and K3,3 need 10 and 9.",
		method: "trivial"
	};
	if (n >= 3 && m > 3 * n - 6) return {
		planar: false,
		reason: `A simple planar graph on ${n} vertices has at most 3n - 6 = ${3 * n - 6} edges, and this one has ${m}.`,
		method: "euler-bound"
	};
	const { isBipartite } = analyzeBipartite(graph);
	if (isBipartite && n >= 3 && m > 2 * n - 4) return {
		planar: false,
		reason: `A simple bipartite planar graph on ${n} vertices has at most 2n - 4 = ${2 * n - 4} edges, and this one has ${m}.`,
		method: "euler-bound"
	};
	const { blocks } = biconnectivity(graph);
	const blockGroups = blocks.map((edgeIds) => edgeIds.map((id) => graph.edge(id)).filter((e) => Boolean(e)).map((e) => [e.source, e.target]));
	const groups = blockGroups.length ? blockGroups : [simple.edges];
	for (const group of groups) {
		const verts = [...new Set(group.flat())];
		if (verts.length <= 4) continue;
		const block = simplify(verts, group);
		if (block.edges.length > 3 * verts.length - 6) return {
			planar: false,
			reason: `One biconnected block has ${verts.length} vertices and ${block.edges.length} edges, more than the planar maximum 3n - 6.`,
			method: "euler-bound"
		};
		if (!demoucron(block)) return {
			planar: false,
			reason: "Path addition reached a fragment with no face it could be drawn in, so no planar embedding exists.",
			method: "path-addition"
		};
	}
	return {
		planar: true,
		reason: "A planar embedding was constructed by path addition.",
		method: "path-addition"
	};
};
//#endregion
//#region src/worked/solutions.ts
/**
* Worked solutions: the whole argument for an answer, written out step by step
* the way it would be on paper, for the graph someone drew.
*
* The server writes these (`api/solution.ts`), because the full text is what a
* Pro pass buys. This module is therefore pure: a graph in, text out, with no
* browser, no React and no network. Every claim comes from the analysis code
* the workbench runs, and where that code searched rather than proved, the
* text says so.
*/
var TOPICS = [
	{
		id: "bipartite",
		name: "Is it bipartite?"
	},
	{
		id: "eulerian",
		name: "Does it have an Eulerian path?"
	},
	{
		id: "chromatic",
		name: "What is its chromatic number?"
	},
	{
		id: "planar",
		name: "Is it planar?"
	},
	{
		id: "dijkstra",
		name: "Shortest paths (Dijkstra)"
	},
	{
		id: "mst",
		name: "Minimum spanning tree (Kruskal)"
	}
];
var isTopic = (value) => TOPICS.some((topic) => topic.id === value);
var num = (value) => Number.isFinite(value) ? String(Math.round(value * 1e4) / 1e4) : "∞";
var count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
var names = (graph, ids) => graph.labels(ids).join(", ") || "none";
var edgeName = (graph, id) => {
	const e = graph.edge(id);
	return `${graph.label(e.source)}${graph.directed ? " → " : "–"}${graph.label(e.target)}`;
};
/** The graph with arrows, loops and repeated edges taken off. */
var simplified = (graph) => {
	const seen = /* @__PURE__ */ new Set();
	const edges = graph.edges.filter((e) => {
		if (e.source === e.target) return false;
		const key = [e.source, e.target].sort().join(" ");
		return seen.has(key) ? false : Boolean(seen.add(key));
	});
	return new Graph({
		vertices: [...graph.vertices],
		edges: edges.map((e) => ({ ...e })),
		directed: false,
		weighted: false
	});
};
var bipartite = (graph) => {
	const question = "Can the vertices be split into two sets so that every edge joins one set to the other?";
	const { isBipartite, oddCycle } = analyzeBipartite(graph);
	const intro = {
		title: "What has to be shown",
		text: `A graph is bipartite when its vertices split into two sides and no edge has both ends on the same side. Try to build the split: put one vertex on side 1, its neighbours on side 2, their neighbours on side 1, and so on. Once the first vertex is placed, every other placement in its component is forced, so if this fails nothing else can work.${graph.directed ? " The direction of the edges does not matter here." : ""}`
	};
	const loop = graph.selfLoops()[0];
	if (loop) {
		const at = graph.label(graph.edge(loop).source);
		return {
			question,
			answer: "No, it is not bipartite.",
			steps: [
				intro,
				{
					title: "Look for an edge that cannot be split",
					text: `There is a loop at ${at}. Both of its ends are ${at}, so they are on the same side wherever ${at} is put.`,
					figure: { edges: [loop] }
				},
				{
					title: "Conclusion",
					text: "One edge that can never cross is enough. The graph is not bipartite."
				}
			]
		};
	}
	const side = /* @__PURE__ */ new Map();
	const rows = [];
	for (const start of graph.vertexIds) {
		if (side.has(start)) continue;
		side.set(start, 0);
		rows.push([
			graph.label(start),
			"1",
			"starts a component"
		]);
		const queue = [start];
		for (let i = 0; i < queue.length; i++) {
			const v = queue[i];
			for (const { to } of graph.neighbors(v)) {
				if (side.has(to)) continue;
				side.set(to, 1 - side.get(v));
				queue.push(to);
				rows.push([
					graph.label(to),
					String(side.get(to) + 1),
					`next to ${graph.label(v)}, on side ${side.get(v) + 1}`
				]);
			}
		}
	}
	const classes = Object.fromEntries(side);
	const placing = {
		title: "Place the vertices",
		text: "Work outwards from the first vertex, giving each new vertex the side its neighbour is not on.",
		table: {
			head: [
				"Vertex",
				"Side",
				"Why"
			],
			rows
		},
		figure: { classes }
	};
	if (isBipartite) {
		const sides = [0, 1].map((s) => graph.vertexIds.filter((id) => side.get(id) === s));
		return {
			question,
			answer: "Yes, it is bipartite.",
			steps: [
				intro,
				placing,
				{
					title: "Check every edge",
					text: graph.size === 0 ? "There are no edges, so there is nothing to break the split." : "The split only works if every edge has one end on each side. It does:",
					table: graph.size ? {
						head: ["Edge", "Sides"],
						rows: graph.edges.map((e) => [edgeName(graph, e.id), `${side.get(e.source) + 1} and ${side.get(e.target) + 1}`])
					} : void 0,
					figure: { classes }
				},
				{
					title: "Conclusion",
					text: `Side 1 is {${names(graph, sides[0])}} and side 2 is {${names(graph, sides[1])}}. No edge stays inside a side, so the graph is bipartite.`,
					figure: { classes }
				}
			]
		};
	}
	const bad = graph.edges.find((e) => side.get(e.source) === side.get(e.target));
	const cycle = oddCycle;
	const around = [...graph.labels(cycle.vertexIds), graph.label(cycle.vertexIds[0])].join(" – ");
	const length = cycle.vertexIds.length;
	return {
		question,
		answer: "No, it is not bipartite.",
		steps: [
			intro,
			placing,
			{
				title: "Find the edge that fails",
				text: `The edge ${edgeName(graph, bad.id)} has both ends on side ${side.get(bad.source) + 1}. The placements were forced, so no other split avoids a clash in this component.`,
				figure: {
					classes,
					edges: [bad.id]
				}
			},
			{
				title: "Give the odd cycle",
				text: `The clash comes from a cycle of odd length: ${around}, which has ${length} edges. Going round it the sides must alternate, and after an odd number of steps you return to the start on the wrong side.`,
				figure: { edges: cycle.edgeIds }
			},
			{
				title: "Conclusion",
				text: "A graph is bipartite exactly when it has no cycle of odd length. This one has such a cycle, so it is not bipartite.",
				figure: { edges: cycle.edgeIds }
			}
		]
	};
};
var eulerian = (graph) => {
	const question = "Is there a walk that uses every edge exactly once?";
	if (graph.size === 0) return "This graph has no edges, so there is no walk to look for. Draw some edges first.";
	const result = analyzeEulerian(graph);
	const active = graph.vertexIds.filter((id) => graph.degree(id) > 0);
	const pieces = connectedComponents(graph).filter((ids) => ids.some((id) => graph.degree(id) > 0));
	const steps = [
		{
			title: "The test to use",
			text: graph.directed ? "Each time the walk passes through a vertex it arrives on one edge and leaves on another. So with arrows, every vertex needs as many edges in as out. A closed walk (a circuit) needs this everywhere; an open walk (a path) allows one vertex with one extra edge out, where it starts, and one with one extra edge in, where it ends. All the edges must also be in one connected piece." : "Each time the walk passes through a vertex it uses two edges, one in and one out. So every vertex needs an even degree, except the two ends of an open walk. With no odd vertices there is a closed walk (a circuit), with exactly two there is an open one (a path), and with more there is neither. All the edges must also be in one connected piece."
		},
		graph.directed ? {
			title: "Compare edges in and out",
			text: `${result.unbalanced.length === 0 ? "Every vertex balances." : `These do not balance: ${result.unbalanced.map((u) => graph.label(u.id)).join(", ")}.`}`,
			table: {
				head: [
					"Vertex",
					"In",
					"Out",
					"Balanced"
				],
				rows: active.map((id) => [
					graph.label(id),
					String(graph.inDegree(id)),
					String(graph.outDegree(id)),
					graph.inDegree(id) === graph.outDegree(id) ? "yes" : "no"
				])
			}
		} : {
			title: "Find the degrees",
			text: `Count the edge ends at each vertex; a loop counts twice. ${result.oddVertices.length === 0 ? "Every degree is even." : `${count(result.oddVertices.length, "vertex has", "vertices have")} odd degree: ${names(graph, result.oddVertices)}.`}`,
			table: {
				head: [
					"Vertex",
					"Degree",
					"Odd or even"
				],
				rows: active.map((id) => [
					graph.label(id),
					String(graph.degree(id)),
					graph.degree(id) % 2 ? "odd" : "even"
				])
			},
			figure: { classes: Object.fromEntries(result.oddVertices.map((id) => [id, 0])) }
		},
		{
			title: "Check the edges are connected",
			text: pieces.length === 1 ? "Every vertex with an edge can be reached from every other, ignoring arrows, so the edges are all in one piece." : `The edges are in ${pieces.length} separate pieces: ${pieces.map((ids) => `{${names(graph, ids)}}`).join(", ")}. A walk cannot jump from one to another.`
		}
	];
	if (result.walk && (result.hasCircuit || result.hasTrail)) {
		const { vertexIds, edgeIds } = result.walk;
		steps.push({
			title: "Build the walk",
			text: `${result.hasCircuit ? "Start anywhere" : `Start at ${graph.label(vertexIds[0])}, which has to be an end`} and follow unused edges; whenever you get stuck back where you began, splice in a detour from a vertex that still has unused edges. This gives: ${graph.labels(vertexIds).join(" → ")}.`,
			table: {
				head: ["Step", "Edge used"],
				rows: edgeIds.map((_, i) => [String(i + 1), `${graph.label(vertexIds[i])} to ${graph.label(vertexIds[i + 1])}`])
			},
			figure: { edges: edgeIds }
		}, {
			title: "Conclusion",
			text: `The walk has ${count(edgeIds.length, "step")} and the graph has ${count(graph.size, "edge")}, so each is used once. ${result.hasCircuit ? "It ends where it began, so it is an Eulerian circuit." : "It ends somewhere else, so it is an Eulerian path, and the degrees rule out a circuit."}`
		});
	} else steps.push({
		title: "Conclusion",
		text: `${result.reason} So no walk uses every edge exactly once.`
	});
	return {
		question,
		answer: result.hasCircuit ? "Yes, it has an Eulerian circuit." : result.hasTrail ? "It has an Eulerian path, but no circuit." : "No, it has neither a path nor a circuit.",
		steps
	};
};
var chromatic = (original) => {
	const loop = original.selfLoops()[0];
	if (loop) return `There is a loop at ${original.label(original.edge(loop).source)}, so that vertex would need a different colour from itself. No colouring exists.`;
	const graph = simplified(original);
	const { lower, upper, exact, coloring } = chromaticNumber(graph).value;
	if (!coloring) return "This graph has no colouring to write out.";
	const clique = maximumClique(graph).value ?? [];
	const odd = analyzeBipartite(graph).oddCycle;
	const sets = Array.from({ length: coloring.count }, (_, c) => graph.vertexIds.filter((id) => coloring.colors[id] === c));
	const inside = (ids) => graph.edges.filter((e) => ids.includes(e.source) && ids.includes(e.target)).map((e) => e.id);
	let bound;
	if (upper === 1) bound = {
		title: "Why no fewer will do",
		text: "There is at least one vertex, and it needs a colour."
	};
	else if (clique.length >= upper) bound = {
		title: "Why no fewer will do",
		text: `${names(graph, clique)} are all joined to one another. No two of them can share a colour, so at least ${clique.length} colours are needed.`,
		figure: { edges: inside(clique) }
	};
	else if (upper === 3 && odd) bound = {
		title: "Why no fewer will do",
		text: `There is an odd cycle: ${[...graph.labels(odd.vertexIds), graph.label(odd.vertexIds[0])].join(" – ")}. Two colours would have to alternate round it, and an odd number of steps ends on the colour it started with. So at least 3 colours are needed.`,
		figure: { edges: odd.edgeIds }
	};
	else if (exact) bound = {
		title: "Why no fewer will do",
		text: `The largest set of vertices all joined to one another has ${clique.length}, which shows only that ${clique.length} colours are needed. Going from there to ${upper} took an exhaustive search: every way of colouring with ${upper - 1} was tried, up to renaming the colours, and each one failed. That is a proof, but by computer; in an exam you would be expected to argue it by cases.`,
		figure: { edges: inside(clique) }
	};
	else bound = {
		title: "How many are certainly needed",
		text: `At least ${lower} colours are needed. This graph is too large to rule out every number between ${lower} and ${upper}, so the exact value is not settled here.`,
		figure: { edges: inside(clique) }
	};
	return {
		question: "What is the fewest colours that give joined vertices different colours?",
		answer: exact ? `The chromatic number is ${upper}.` : `The chromatic number is between ${lower} and ${upper}.`,
		steps: [
			{
				title: "What has to be shown",
				text: "Two things. First, a colouring that works, which shows that many colours are enough. Second, a reason why no smaller number can work. One without the other is not an answer."
			},
			{
				title: `A colouring with ${count(upper, "colour")}`,
				text: "Each row is a set of vertices that get the same colour.",
				table: {
					head: ["Colour", "Vertices"],
					rows: sets.map((ids, i) => [String(i + 1), names(graph, ids)])
				},
				figure: { classes: coloring.colors }
			},
			{
				title: "Check the colouring",
				text: graph.size ? "Every edge must join two different colours. It does:" : "There are no edges, so nothing can clash.",
				table: graph.size ? {
					head: ["Edge", "Colours"],
					rows: graph.edges.map((e) => [edgeName(graph, e.id), `${coloring.colors[e.source] + 1} and ${coloring.colors[e.target] + 1}`])
				} : void 0,
				figure: { classes: coloring.colors }
			},
			bound,
			{
				title: "Conclusion",
				text: exact ? `${count(upper, "colour is", "colours are")} enough, and no fewer will do. The chromatic number is ${upper}.` : `The chromatic number is at least ${lower} and at most ${upper}.`,
				figure: { classes: coloring.colors }
			}
		]
	};
};
/**
* A subgraph that is not planar but would be with any one edge removed. By
* Kuratowski's theorem that is K5 or K3,3 with some edges subdivided, which is
* the evidence a written answer needs.
*/
var kuratowski = (graph) => {
	const build = (edges) => {
		const keep = edges.map((id) => ({ ...graph.edge(id) }));
		const used = new Set(keep.flatMap((e) => [e.source, e.target]));
		return new Graph({
			vertices: graph.vertices.filter((v) => used.has(v.id)),
			edges: keep,
			directed: false,
			weighted: false
		});
	};
	let edges = [...graph.edgeIds];
	for (const id of graph.edgeIds) {
		const fewer = edges.filter((other) => other !== id);
		if (analyzePlanarity(build(fewer)).planar === false) edges = fewer;
	}
	const core = build(edges);
	const corners = core.vertexIds.filter((id) => core.degree(id) > 2);
	const all = (degree) => corners.every((id) => core.degree(id) === degree);
	if (corners.length === 5 && all(4)) return {
		edges,
		corners,
		name: "K5"
	};
	if (corners.length === 6 && all(3)) return {
		edges,
		corners,
		name: "K3,3"
	};
	return null;
};
/** The paths of a subdivision, from corner to corner. */
var pathsBetween = (graph, edges, corners) => {
	const left = new Set(edges);
	const from = (v) => [...left].map((id) => graph.edge(id)).find((e) => e.source === v || e.target === v);
	const paths = [];
	for (const corner of corners) for (let edge = from(corner); edge; edge = from(corner)) {
		const path = [corner];
		for (let next = edge; next;) {
			left.delete(next.id);
			const at = path[path.length - 1];
			const to = next.source === at ? next.target : next.source;
			path.push(to);
			next = corners.includes(to) ? void 0 : from(to);
		}
		paths.push(path);
	}
	return paths;
};
var planar = (original) => {
	const graph = simplified(original);
	const { planar: isPlanar } = analyzePlanarity(graph);
	if (isPlanar === null) return "This graph is too large to test.";
	const v = graph.order;
	const e = graph.size;
	const question = "Can it be drawn in the plane with no two edges crossing?";
	const steps = [{
		title: "What has to be shown",
		text: `To show a graph is planar, give a drawing with no crossings. To show it is not, either count: a planar graph with 3 or more vertices has at most 3V − 6 edges; or find a copy of K5 or K3,3 inside it, possibly with extra vertices along the edges (Kuratowski’s theorem).${original.size !== e ? " Loops and repeated edges never cause a crossing, so they are left out." : ""}`
	}];
	if (v >= 3) {
		const most = 3 * v - 6;
		steps.push({
			title: "Count the edges",
			text: `Here V = ${v} and E = ${e}, and 3V − 6 = 3 × ${v} − 6 = ${most}. ${e > most ? `${e} is more than ${most}, which no planar graph can have.` : `${e} is no more than ${most}, so this count does not rule it out. Passing it does not prove the graph is planar either.`}`,
			table: {
				head: [
					"Vertices",
					"Edges",
					"Most allowed"
				],
				rows: [[
					String(v),
					String(e),
					String(most)
				]]
			}
		});
		if (e > most) {
			steps.push({
				title: "Conclusion",
				text: "The graph has too many edges to be planar. It is not planar."
			});
			return {
				question,
				answer: "No, it is not planar.",
				steps
			};
		}
	} else steps.push({
		title: "Count the vertices",
		text: "There are fewer than 3 vertices, so at most one edge is left to draw and nothing can cross."
	});
	if (!isPlanar) {
		const found = kuratowski(graph);
		if (!found) return "The evidence for this graph could not be written out.";
		const paths = pathsBetween(graph, found.edges, found.corners);
		const extra = paths.some((path) => path.length > 2);
		let sides = "";
		if (found.name === "K3,3") {
			const first = found.corners[0];
			const across = new Set(paths.filter((p) => p.includes(first) && (p[0] === first || p.at(-1) === first)).map((p) => p[0] === first ? p.at(-1) : p[0]));
			const other = found.corners.filter((id) => across.has(id));
			sides = ` The two sides are {${names(graph, found.corners.filter((id) => !across.has(id)))}} and {${names(graph, other)}}, and each vertex on one side is joined to all three on the other.`;
		}
		steps.push({
			title: `Find a ${found.name} inside`,
			text: `Delete edges one at a time, keeping the graph not planar, until no more can go. What is left is ${extra ? `${found.name} with extra vertices along some edges` : `exactly ${found.name}`}. Its corners are ${names(graph, found.corners)}.${sides}`,
			table: {
				head: ["Between", "Route"],
				rows: paths.map((p) => [`${graph.label(p[0])} and ${graph.label(p.at(-1))}`, graph.labels(p).join(" – ")])
			},
			figure: { edges: found.edges }
		}, {
			title: "Conclusion",
			text: `${found.name} cannot be drawn without a crossing, and putting extra vertices along an edge does not change that. A graph that contains one cannot be planar, so this graph is not planar.`,
			figure: { edges: found.edges }
		});
		return {
			question,
			answer: "No, it is not planar.",
			steps
		};
	}
	const pieces = connectedComponents(graph).length;
	const faces = 1 + pieces - v + e;
	steps.push({
		title: "Show that a drawing exists",
		text: `${e === 0 ? "With no edges there is nothing to cross." : "Start from a cycle, if there is one, and add the rest one path at a time, each inside a region that touches both of its ends. Doing this by computer places every edge without a crossing, so a flat drawing exists. For a written answer, drag the vertices on the canvas until nothing crosses and copy that drawing."}`
	}, {
		title: "Check with Euler’s formula",
		text: `A flat drawing satisfies V − E + F = 1 + C, where C is the number of connected pieces. Here F = 1 + ${pieces} − ${v} + ${e} = ${faces}. Your drawing should have ${count(faces, "region")}, counting the outside.`,
		table: {
			head: [
				"V",
				"E",
				"C",
				"F"
			],
			rows: [[
				String(v),
				String(e),
				String(pieces),
				String(faces)
			]]
		}
	}, {
		title: "Conclusion",
		text: "The graph can be drawn with no crossings, so it is planar."
	});
	return {
		question,
		answer: "Yes, it is planar.",
		steps
	};
};
var dijkstra = (graph, source) => {
	if (hasNegativeWeights(graph)) return "An edge has a negative weight, so Dijkstra’s algorithm cannot be used here. Bellman-Ford can, and it is in the Algorithms menu.";
	const ids = graph.vertexIds;
	const dist = new Map(ids.map((id) => [id, Infinity]));
	const via = /* @__PURE__ */ new Map();
	const done = /* @__PURE__ */ new Set();
	dist.set(source, 0);
	const cell = (id) => `${num(dist.get(id))}${via.has(id) ? ` (${graph.label(via.get(id).from)})` : ""}`;
	const rows = [["start", ...ids.map(cell)]];
	const notes = [];
	for (;;) {
		let next = null;
		for (const id of ids) if (!done.has(id) && dist.get(id) < (next === null ? Infinity : dist.get(next))) next = id;
		if (next === null) break;
		done.add(next);
		const at = dist.get(next);
		const changes = [];
		for (const { to, edgeId } of graph.successors(next)) {
			if (done.has(to)) continue;
			const through = at + graph.weight(edgeId);
			if (through < dist.get(to)) {
				changes.push(`${graph.label(to)}: ${num(at)} + ${num(graph.weight(edgeId))} = ${num(through)}, better than ${num(dist.get(to))}`);
				dist.set(to, through);
				via.set(to, {
					from: next,
					edge: edgeId
				});
			}
		}
		rows.push([graph.label(next), ...ids.map((id) => done.has(id) && id !== next ? "·" : cell(id))]);
		notes.push([
			graph.label(next),
			num(at),
			changes.join("; ") || "nothing improves"
		]);
	}
	const routeTo = (id) => {
		const route = [id];
		for (let step = via.get(id); step; step = via.get(step.from)) route.unshift(step.from);
		return route;
	};
	const reached = ids.filter((id) => id !== source && done.has(id));
	const missed = ids.filter((id) => !done.has(id));
	const from = graph.label(source);
	const tree = [...via.values()].map((step) => step.edge);
	return {
		question: `What is the shortest distance from ${from} to each vertex?`,
		answer: reached.length ? reached.map((id) => `${graph.label(id)} ${num(dist.get(id))}`).join(", ") : `Nothing can be reached from ${from}.`,
		steps: [
			{
				title: "Set up",
				text: `Give ${from} the distance 0 and every other vertex ∞. At each turn, settle the unsettled vertex with the smallest distance, then see whether going through it shortens the way to its neighbours.${graph.weighted ? "" : " This graph has no weights, so every edge counts as 1."}`
			},
			{
				title: "Settle the vertices in turn",
				text: "Each line is one turn: the vertex settled, its final distance, and what it improves.",
				table: {
					head: [
						"Settle",
						"Distance",
						"Improvements"
					],
					rows: notes
				}
			},
			{
				title: "The full table",
				text: "The same turns in the layout usually asked for. A letter in brackets is the vertex the best route so far comes from, and a dot is a vertex already settled.",
				table: {
					head: ["Settled", ...graph.labels(ids)],
					rows
				}
			},
			{
				title: "Read off the routes",
				text: `Follow the letters in brackets back to ${from}.${missed.length ? ` There is no route to ${names(graph, missed)}.` : ""}`,
				table: {
					head: [
						"To",
						"Distance",
						"Route"
					],
					rows: reached.map((id) => [
						graph.label(id),
						num(dist.get(id)),
						graph.labels(routeTo(id)).join(" → ")
					])
				},
				figure: { edges: tree }
			},
			{
				title: "Why these are shortest",
				text: "When a vertex is settled, every other unsettled vertex is at least as far away. Any other route to it would have to pass through one of them first, and no edge has a negative weight, so that route could not be shorter.",
				figure: { edges: tree }
			}
		]
	};
};
var mst = (graph) => {
	if (graph.directed) return "Spanning trees are for graphs without arrows. Turn off “Directed” to use this one.";
	const group = new Map(graph.vertexIds.map((id) => [id, [id]]));
	const order = graph.edges.map((e, i) => ({
		id: e.id,
		i
	})).sort((a, b) => graph.weight(a.id) - graph.weight(b.id) || a.i - b.i);
	const chosen = [];
	let total = 0;
	const rows = order.map(({ id }) => {
		const e = graph.edge(id);
		const a = group.get(e.source);
		const b = group.get(e.target);
		const label = [edgeName(graph, id), num(graph.weight(id))];
		if (a === b) return [
			...label,
			"skip",
			"its ends are already connected, so it would make a cycle"
		];
		const why = `joins {${names(graph, a)}} to {${names(graph, b)}}`;
		const merged = [...a, ...b];
		for (const v of merged) group.set(v, merged);
		chosen.push(id);
		total += graph.weight(id);
		return [
			...label,
			"take",
			why
		];
	});
	const trees = new Set(group.values()).size;
	const connected = trees === 1;
	const sum = chosen.map((id) => num(graph.weight(id))).join(" + ");
	return {
		question: "Which edges connect every vertex for the least total weight?",
		answer: connected ? `The minimum spanning tree has total weight ${num(total)}.` : `There is no spanning tree, because the graph is not connected. The best forest has total weight ${num(total)}.`,
		steps: [
			{
				title: "The method",
				text: `Kruskal’s algorithm: take the edges from lightest to heaviest, and keep each one unless it would close a cycle.${graph.weighted ? "" : " This graph has no weights, so every edge counts as 1 and every spanning tree is a minimum one."} A tree on ${graph.order} vertices has ${graph.order - 1} edges, so stop there.`
			},
			{
				title: "Go through the edges in order",
				text: order.length ? "Edges of equal weight can be taken in either order." : "There are no edges.",
				table: order.length ? {
					head: [
						"Edge",
						"Weight",
						"Take it?",
						"Why"
					],
					rows
				} : void 0,
				figure: { edges: chosen }
			},
			{
				title: "Add up the weights",
				text: chosen.length ? `${sum}${chosen.length > 1 ? ` = ${num(total)}` : ""}.` : "No edges were taken, so the total is 0.",
				table: chosen.length ? {
					head: ["Edge", "Weight"],
					rows: chosen.map((id) => [edgeName(graph, id), num(graph.weight(id))])
				} : void 0,
				figure: { edges: chosen }
			},
			{
				title: "Conclusion",
				text: connected ? `${count(chosen.length, "edge connects", "edges connect")} all ${count(graph.order, "vertex", "vertices")} with no cycle. Each edge taken was the lightest one joining its group to the rest, so some minimum tree contains it, and the total of ${num(total)} cannot be beaten.` : `The graph is in ${trees} separate pieces, so no tree reaches every vertex. These edges connect each piece for the least weight, ${num(total)} in all.`,
				figure: { edges: chosen }
			}
		]
	};
};
var WRITERS = {
	bipartite,
	eulerian,
	chromatic,
	planar,
	dijkstra,
	mst
};
var workedSolution = (topic, doc, source) => {
	const graph = new Graph(doc);
	if (graph.order === 0) return {
		ok: false,
		reason: "Draw a graph first, then ask for its solution."
	};
	if (graph.order > 30 || graph.size > 200) return {
		ok: false,
		reason: `Worked solutions stop at 30 vertices and 200 edges. Past that they are too long to follow.`
	};
	const from = source !== void 0 && graph.hasVertex(source) ? source : graph.vertexIds[0];
	const written = WRITERS[topic](graph, from);
	return typeof written === "string" ? {
		ok: false,
		reason: written
	} : {
		ok: true,
		solution: {
			topic,
			...written
		}
	};
};
//#endregion
//#region src/pro/plans.ts
/**
* What a Pro pass costs and how long it lasts. The server charges from this
* list and the screen shows it, so a price is changed here and nowhere else.
* Amounts are in cents. Passes are bought once; nothing renews.
*/
var PLANS = [{
	id: "semester",
	name: "Semester pass",
	days: 150,
	amount: 1200,
	length: "5 months"
}, {
	id: "year",
	name: "Year pass",
	days: 365,
	amount: 3e3,
	length: "12 months"
}];
var planById = (id) => PLANS.find((plan) => plan.id === id);
//#endregion
//#region src/worked/server.ts
/**
* What the functions in `api/` need from the app, gathered so it can be built
* into one plain file for them (`api/_app.js`, by `vite.config.api.ts`).
* Vercel does not bundle functions, and Node cannot follow the app's own
* imports, which leave out file extensions.
*/
/** How much of a solution is shown to someone without a pass. */
var FREE_STEPS = 2;
/** Writes the solution asked for. Without a pass, only its opening leaves here. */
var answerRequest = (input, hasPass) => {
	const request = typeof input === "object" && input !== null ? input : {};
	if (!isTopic(request.topic)) return {
		ok: false,
		reason: "That is not a topic with a worked solution."
	};
	const session = readSession(JSON.stringify({ graph: request.graph }));
	if (!session) return {
		ok: false,
		reason: "That graph could not be read."
	};
	const source = typeof request.source === "string" ? request.source : void 0;
	const result = workedSolution(request.topic, session.graph, source);
	if (!result.ok) return result;
	const { solution } = result;
	if (hasPass) return {
		ok: true,
		body: {
			solution,
			locked: []
		}
	};
	const shown = solution.steps.slice(0, 2);
	return {
		ok: true,
		body: {
			solution: {
				...solution,
				steps: shown
			},
			locked: solution.steps.slice(2).map((step) => step.title)
		}
	};
};
//#endregion
export { FREE_STEPS, answerRequest, planById };
