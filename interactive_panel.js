globalThis.mountPikoPanel = (() => {
    "use strict";

    return function mount(data, main) {
    const measured = data.approximate_dominant_quantized_colors || [];
    const swatches = Object.values(data.palette).flat();
    const byId = new Map(swatches.map(c => [c.id, c]));
    const expanded = data.expanded_gradient_paths;
    const standard = data.standard_documents;

    function colorId(hex) {
        return "color_" + hex.replace(/^#/,"").toUpperCase();
    }

    function standardDocument(kind,ids,body) {
        return {
            schema:"piko."+kind,
            schema_version:"1.0.0",
            source:standard.analysis.source,
            colors:[...new Set(ids)].sort().map(id => {
                if (!standard.registry[id])
                    throw new Error("Unknown color ID: "+id);
                return standard.registry[id];
            }),
            data:body
        };
    }

    function gradientRecords(indices) {
        return [...indices].sort((a,b)=>a-b)
            .map(i=>standard.gradients.data.paths[i]);
    }

    function gradientColorIds(records) {
        return records.flatMap(p=>p.stops.map(s=>s.color_id));
    }

    function canonicalJSON(value) {
        function sort(v) {
            if (Array.isArray(v)) return v.map(sort);
            if (v && typeof v === "object")
                return Object.fromEntries(
                    Object.keys(v).sort().map(k=>[k,sort(v[k])])
                );
            return v;
        }
        return JSON.stringify(sort(value));
    }

    function importedGradientIndices(records) {
        if (!Array.isArray(records))
            throw new Error("Invalid gradient array");
        const indices=records.map(record=>{
            const i=standard.gradients.data.paths.findIndex(p=>p.id===record.id);
            if (i<0 || canonicalJSON(record)!==
                canonicalJSON(standard.gradients.data.paths[i]))
                throw new Error("Unknown or modified gradient");
            return i;
        });
        if (new Set(indices).size!==indices.length)
            throw new Error("Duplicate gradient ID");
        return indices;
    }

    const paths = expanded.map(path => path.stops.map((stop,i) => {
        const id = `${path.id}_stop_${String(i+1).padStart(2,"0")}`;
        byId.set(id,{
            ...stop,id,
            role: stop.origin.replaceAll("_"," ")
        });
        return id;
    }));
    const colors = new Map();
    const selectedColors = new Set();
    const selectedGradients = new Set();
    const exportGradients = new Set();
    const controls = [];

    function normalize(hex) {
        return hex.toUpperCase();
    }

    function register(color) {
        const hex = normalize(color.hex);
        if (!colors.has(hex)) {
            const match = measured.find(c => normalize(c.hex) === hex);
            colors.set(hex, {
                hex,
                rgb: [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)),
                id: color.id || `measured_${hex.slice(1).toLowerCase()}`,
                role: color.role || "Measured color",
                approx_share: match ? match.approx_share : null,
                origin: color.origin || (match ? "sampled" : "semantic_swatch")
            });
        }
        return hex;
    }

    swatches.forEach(register);
    measured.forEach(register);

    const el = (tag, cls, text) => {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    const section = el("section", "piko-interactive");
    section.append(el("h2", "", "Dominant Colors"));
    section.append(el("p", "interaction-hint",
        "Click to select · Double-click for details"));

    const plate = el("div", "proportional-plate");
    section.append(plate);

    const detail = el("div", "color-detail");
    detail.hidden = true;
    section.append(detail);

    function showDetail(color) {
        detail.replaceChildren();
        const chip = el("div", "detail-chip");
        chip.style.backgroundColor = color.hex;
        detail.append(chip);
        const info = el("div");
        info.append(
            el("strong", "", PikoNames.describe(color.hex).name),
            el("div", "", PikoNames.describe(color.hex).description),
            el("div", "", color.hex),
            el("div", "", `RGB ${color.rgb.join(", ")}`),
            el("div", "", color.role),
            el("div", "", color.approx_share === null
                ? "No independently measured share"
                : `${(color.approx_share * 100).toFixed(2)}% of sampled pixels`)
        );
        detail.append(info);
        const close = el("button", "panel-button", "Close");
        close.onclick = () => detail.hidden = true;
        detail.append(close);
        detail.hidden = false;
    }

    function bind(node, kind, key, inspect) {
        let timer = null;
        node.setAttribute("aria-pressed", "false");
        controls.push({node, kind, key});

        function toggle() {
            const set = kind === "color" ? selectedColors : selectedGradients;
            if (set.has(key)) set.delete(key);
            else set.add(key);
            update();
        }

        node.addEventListener("click", event => {
            if (event.detail === 0) {
                toggle();
                return;
            }
            clearTimeout(timer);
            timer = setTimeout(toggle, 300);
        });

        node.addEventListener("dblclick", event => {
            event.preventDefault();
            clearTimeout(timer);
            if (inspect) inspect();
        });
    }

    // Recursive binary treemap: rectangle areas follow measured shares.
    function layout(items, x, y, w, h) {
        if (!items.length) return;
        if (items.length === 1) {
            const item = items[0];
            const hex = normalize(item.hex);
            const tile = el("button", "color-tile");
            tile.type = "button";
            tile.style.left = `${x}%`;
            tile.style.top = `${y}%`;
            tile.style.width = `${w}%`;
            tile.style.height = `${h}%`;
            tile.style.backgroundColor = hex;
            tile.setAttribute("aria-label", `Select color ${hex}`);
            bind(tile, "color", hex, () => showDetail(colors.get(hex)));
            plate.append(tile);
            return;
        }

        const total = items.reduce((sum,c) => sum+c.approx_share,0);
        let split = 1;
        let sum = items[0].approx_share;

        while (split < items.length-1 &&
               Math.abs(sum + items[split].approx_share - total/2) <
               Math.abs(sum - total/2)) {
            sum += items[split].approx_share;
            split++;
        }

        const fraction = sum / total;
        if (w * 2 >= h) {
            layout(items.slice(0,split), x,y,w*fraction,h);
            layout(items.slice(split), x+w*fraction,y,w*(1-fraction),h);
        } else {
            layout(items.slice(0,split), x,y,w,h*fraction);
            layout(items.slice(split), x,y+h*fraction,w,h*(1-fraction));
        }
    }

    layout(
        measured.filter(c => c.approx_share > 0)
            .sort((a,b) => b.approx_share-a.approx_share),
        0,0,100,100
    );

    const total = measured.reduce((s,c) => s+c.approx_share,0);
    section.append(el("p", "interaction-hint",
        `Displayed coverage: ${(total*100).toFixed(1)}% of sampled pixels`));

    const gradientSection = el("section");
    gradientSection.append(el("h2", "", "Gradient Paths"));
    gradientSection.append(el("p","interaction-hint",
        expanded.length < 5
            ? "Fewer than five paths passed the perceptual quality gates. Weak or redundant paths were omitted."
            : "Five paths passed the perceptual identity and diversity gates."));
    gradientSection.append(el("p","interaction-hint",
        "Checkboxes select full paths for gradient_paths.json. Click a gradient bar or individual color to add it to your separate manual selection."));

    paths.forEach((path,index) => {
        const entries = path.map(id => byId.get(id)).filter(Boolean);
        if (entries.length < 2) return;

        const row = el("div", "selectable-gradient-row");
        const heading = el("div","gradient-heading");
        heading.append(el("h3","","Path "+(index+1)+" · "+expanded[index].name));
        const label = el("label","path-export-control");
        const checkbox = el("input");
        checkbox.type = "checkbox";
        checkbox.dataset.exportPath = String(index);
        checkbox.setAttribute("aria-label",`Include path ${index+1} in gradient export`);
        checkbox.onchange = () => {
            if (checkbox.checked) exportGradients.add(index);
            else exportGradients.delete(index);
            update();
        };
        label.append(checkbox,document.createTextNode("Include path"));
        heading.append(label);
        row.append(heading);
        const gradient = el("button", "selectable-gradient");
        gradient.type = "button";
        gradient.style.background =
            `linear-gradient(90deg,${entries.map(c => c.hex).join(",")})`;
        gradient.dataset.pathId = expanded[index].id;
        gradient.setAttribute("aria-label", `Select gradient ${index+1}`);
        bind(gradient, "gradient", index, () => {
            detail.replaceChildren();
            detail.append(el("strong", "", `Gradient ${index+1}`));
            entries.forEach(c => detail.append(
                el("div", "", `${PikoNames.describe(c.hex).name} · ${c.hex}`)
            ));
            detail.hidden = false;
            detail.scrollIntoView({block:"nearest"});
        });

        const stops = el("div", "gradient-stops");
        entries.forEach(c => {
            const hex = register(c);
            const stop = el("button", "gradient-stop");
            stop.type = "button";
            stop.style.backgroundColor = hex;
            stop.setAttribute("aria-label", `Select color ${hex}`);
            bind(stop, "color", hex, () => showDetail(colors.get(hex)));
            stops.append(stop);
        });

        row.append(gradient, stops);
        gradientSection.append(row);
    });

    const exchange = el("section");
    exchange.append(el("h2", "", "3 · Manual Selection — color_selection.json"));
    exchange.append(el("p","interaction-hint",
        "Only manually selected colors and gradient bars. Independent of the full-path export checkboxes."));

    const summary = el("p", "interaction-hint");
    const display = el("textarea", "selection-json");
    display.readOnly = true;
    display.spellcheck = false;
    display.setAttribute("aria-label", "Selected color system JSON");

    const toolbar = el("div", "selection-toolbar");
    const status = el("p", "interaction-hint");
    status.setAttribute("role", "status");

    function action(label, fn) {
        const button = el("button", "panel-button", label);
        button.type = "button";
        button.onclick = fn;
        toolbar.append(button);
    }

    function payload() {
        const ids=[...selectedColors].map(colorId).sort();
        const gradients=gradientRecords(selectedGradients);
        return standardDocument(
            "color_selection",
            [...ids,...gradientColorIds(gradients)],
            {selected_color_ids:ids,selected_gradients:gradients}
        );
    }

    function update() {
        controls.forEach(({node,kind,key}) => {
            const active = kind === "color"
                ? selectedColors.has(key)
                : selectedGradients.has(key);
            node.classList.toggle("is-selected",active);
            node.setAttribute("aria-pressed",String(active));
        });
        display.value = JSON.stringify(payload(),null,2);
        refreshExtraPanels();
        summary.textContent =
            `${selectedColors.size} colors · ${selectedGradients.size} gradients`;
    }

    action("Copy JSON", async () => {
        try {
            await navigator.clipboard.writeText(display.value);
            status.textContent = "JSON copied.";
        } catch {
            display.select();
            const copied = document.execCommand("copy");
            status.textContent = copied ? "JSON copied." : "Use Cmd+C to copy.";
        }
    });

    action("Save JSON", () => {
        const blob = new Blob([display.value],{type:"application/json"});
        const url = URL.createObjectURL(blob);
        const link = el("a");
        link.href = url;
        link.download = "color_selection.json";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url),1000);
        status.textContent = "Selection exported.";
    });

    const input = el("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.hidden = true;

    action("Import JSON", () => input.click());

    input.onchange = async () => {
        try {
            if (!input.files.length) return;
            const imported = JSON.parse(await input.files[0].text());
            if (imported.schema!=="piko.color_selection" ||
                imported.schema_version!=="1.0.0" ||
                !sameSource(imported))
                throw new Error("Unsupported schema or source");

            const ids=imported.data?.selected_color_ids;
            if (!Array.isArray(ids) || new Set(ids).size!==ids.length)
                throw new Error("Invalid selected color IDs");

            const nextColors=ids.map(id=>{
                const record=standard.registry[id];
                if (!record || !colors.has(record.hex))
                    throw new Error("Unknown selected color");
                return record.hex;
            });

            const nextGradients=importedGradientIndices(
                imported.data.selected_gradients
            );
            const gradients=gradientRecords(nextGradients);
            const expected=standardDocument(
                "color_selection",
                [...ids,...gradientColorIds(gradients)],
                {selected_color_ids:[...ids].sort(),selected_gradients:gradients}
            );
            if (canonicalJSON(imported)!==canonicalJSON(expected))
                throw new Error("Invalid color selection document");

            selectedColors.clear();
            selectedGradients.clear();
            nextColors.forEach(c => selectedColors.add(c));
            nextGradients.forEach(g => selectedGradients.add(g));
            update();
            status.textContent = "Selection imported.";
        } catch (error) {
            status.textContent = `Import rejected: ${error.message}`;
        } finally {
            input.value = "";
        }
    };

    action("Clear", () => {
        selectedColors.clear();
        selectedGradients.clear();
        update();
        status.textContent = "Selection cleared.";
    });

    exchange.append(summary,toolbar,input,display,status);


    const analysisPayload=standard.analysis;

    function gradientPayload() {
        const records=gradientRecords(exportGradients);
        return standardDocument(
            "gradient_paths",
            gradientColorIds(records),
            {paths:records}
        );
    }

    function sameSource(value) {
        return canonicalJSON(value.source)===
            canonicalJSON(standard.analysis.source);
    }

    function makeExchange(title,filename,getValue,acceptValue) {
        const panel = el("section","independent-json-panel");
        panel.append(el("h2","",title));

        const buttons = el("div","selection-toolbar");
        const box = el("textarea","selection-json");
        box.readOnly = true;
        box.spellcheck = false;
        box.setAttribute("aria-label",title);

        const message = el("p","interaction-hint");
        message.setAttribute("role","status");

        const file = el("input");
        file.type = "file";
        file.accept = ".json,application/json";
        file.hidden = true;

        function button(label,fn) {
            const b = el("button","panel-button",label);
            b.type = "button";
            b.onclick = fn;
            buttons.append(b);
        }

        function refresh() {
            box.value = JSON.stringify(getValue(),null,2);
        }

        button("Copy JSON",async () => {
            try {
                await navigator.clipboard.writeText(box.value);
                message.textContent = "JSON copied.";
            } catch {
                box.select();
                message.textContent = document.execCommand("copy")
                    ? "JSON copied." : "Use Cmd+C to copy.";
            }
        });

        button("Save JSON",() => {
            const url = URL.createObjectURL(
                new Blob([box.value],{type:"application/json"})
            );
            const link = el("a");
            link.href = url;
            link.download = filename;
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url),1000);
            message.textContent = "JSON exported.";
        });

        button("Import JSON",() => file.click());

        file.onchange = async () => {
            try {
                if (!file.files.length) return;
                const value = JSON.parse(await file.files[0].text());
                if (!sameSource(value))
                    throw new Error("Source identity mismatch");
                acceptValue(value);
                refresh();
                message.textContent = "JSON imported and verified.";
            } catch (error) {
                message.textContent = "Import rejected: "+error.message;
            } finally {
                file.value = "";
            }
        };

        panel.append(buttons,file,box,message);
        refresh();
        return {panel,refresh};
    }

    const analysisPanel = makeExchange(
        "2 · Full Dominant Color Analysis — color_analysis.json",
        "color_analysis.json",
        () => analysisPayload,
        value => {
            function canonical(v) {
                if (Array.isArray(v)) return v.map(canonical);
                if (v && typeof v === "object")
                    return Object.fromEntries(
                        Object.keys(v).sort().map(k => [k,canonical(v[k])])
                    );
                return v;
            }
            if (JSON.stringify(canonical(value)) !==
                JSON.stringify(canonical(analysisPayload)))
                throw new Error("Analysis differs from immutable measured source");
        }
    );

    const gradientPanel = makeExchange(
        "1 · Full Gradient Paths — gradient_paths.json",
        "gradient_paths.json",
        gradientPayload,
        value => {
            if (value.schema!=="piko.gradient_paths" ||
                value.schema_version!=="1.0.0" ||
                !sameSource(value))
                throw new Error("Invalid gradient schema or source");

            const indices=importedGradientIndices(value.data?.paths);
            const records=gradientRecords(indices);
            const expected=standardDocument(
                "gradient_paths",gradientColorIds(records),{paths:records}
            );

            if (canonicalJSON(value)!==canonicalJSON(expected))
                throw new Error("Invalid gradient document");

            exportGradients.clear();
            indices.forEach(i => exportGradients.add(i));
            update();
        }
    );

    function refreshExtraPanels() {
        main.querySelectorAll("[data-export-path]").forEach(box => {
            box.checked = exportGradients.has(Number(box.dataset.exportPath));
        });
        analysisPanel.refresh();
        gradientPanel.refresh();
        exportCount.textContent = `${exportGradients.size} of ${expanded.length} full paths selected for export`;
    }


    const exportToolbar = el("div","selection-toolbar");
    const exportCount = el("p","interaction-hint");
    const selectAll = el("button","panel-button","Include all available paths");
    selectAll.onclick = () => {
        expanded.forEach((_,i) => exportGradients.add(i));
        update();
    };
    const clearPaths = el("button","panel-button","Clear path export");
    clearPaths.onclick = () => {
        exportGradients.clear();
        update();
    };
    exportToolbar.append(selectAll,clearPaths);
    gradientSection.insertBefore(exportToolbar,gradientSection.children[2] || null);
    gradientSection.insertBefore(exportCount,gradientSection.children[3] || null);



    const sourceSection = [...main.querySelectorAll("section")]
        .find(s => s.querySelector("img"));

    const operations = el("section","copy-sector");
    operations.append(el("h2","","Copy Color System"));
    const copyButtons = el("div","copy-operations");
    const copyStatus = el("p","interaction-hint");
    copyStatus.setAttribute("role","status");
    copyStatus.setAttribute("aria-live","polite");

    async function copyDocument(label,doc){
        const text=JSON.stringify(doc,null,2);
        try{
            await navigator.clipboard.writeText(text);
        }catch(error){
            const field=el("textarea");
            field.value=text;
            field.style.cssText="position:fixed;left:-9999px;top:0";
            document.body.append(field);
            field.select();
            let copied=false;
            try{
                copied=document.execCommand("copy");
            }finally{
                field.remove();
            }
            if(!copied)throw new Error("Clipboard unavailable");
        }
        copyStatus.textContent=label+" copied.";
    }

    [
        ["Copy Color Analysis",()=>standard.analysis],
        ["Copy Gradient Paths",gradientPayload],
        ["Copy Color Selection",payload]
    ].forEach(([label,getDocument])=>{
        const button=el("button","panel-button",label);
        button.type="button";
        button.onclick=async()=>{
            try{
                await copyDocument(label.replace(/^Copy /,""),getDocument());
            }catch(error){
                copyStatus.textContent="Clipboard unavailable. Please allow clipboard access.";
            }
        };
        copyButtons.append(button);
    });

    operations.append(copyButtons,copyStatus);

    const surface=el("div","painter-surface");
    surface.append(section,gradientSection);

    const clearSelection=el("button","panel-button","Clear selection");
    clearSelection.type="button";
    clearSelection.onclick=()=>{
        selectedColors.clear();
        selectedGradients.clear();
        detail.hidden=true;
        update();
    };
    const manualToolbar=el("div","selection-toolbar");
    manualToolbar.append(clearSelection);
    section.append(summary,manualToolbar);

    const reference=el("section","color-reference");
    reference.append(el("h2","","Color Reference Shelf"));
    const grid=el("div","reference-grid");

    measured.forEach(item=>{
        const hex=normalize(item.hex);
        const named=PikoNames.describe(hex);
        const card=el("button","reference-color");
        card.type="button";
        card.setAttribute("aria-label",`${named.name} ${hex}`);
        const chip=el("span","reference-chip");
        chip.style.backgroundColor=hex;
        const info=el("span");
        info.append(
            el("div","reference-name",named.name),
            el("div","reference-meta",`${hex} · ${(item.approx_share*100).toFixed(1)}%`),
            el("div","reference-meta",named.description)
        );
        card.append(chip,info);
        bind(card,"color",hex,()=>showDetail(colors.get(hex)));
        grid.append(card);
    });

    reference.append(grid);
    main.replaceChildren(operations,surface,reference);
    if(sourceSection)main.append(sourceSection);

    // Keep the existing standard serializers and independent selection states.
    // Inventory integration can consume a snapshot without storing source pixels.
    main.pikoInventorySnapshot=()=>({
        analysis:JSON.parse(JSON.stringify(standard.analysis)),
        gradients:gradientPayload(),
        selection:payload()
    });

    update();
    };
})();
