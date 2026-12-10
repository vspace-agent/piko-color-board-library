"use strict";
globalThis.PikoNames = (() => {
    const original = {
    "#101018": {
        "name": "Night Black",
        "referenceRole": "deepest shadows / near-black ground"
    },
    "#101030": {
        "name": "Midnight Indigo",
        "referenceRole": "dominant night field"
    },
    "#303050": {
        "name": "Smoky Indigo",
        "referenceRole": "lifted dark blue-violet"
    },
    "#301030": {
        "name": "Black Plum",
        "referenceRole": "dark violet mass"
    },
    "#301050": {
        "name": "Deep Plum",
        "referenceRole": "mesa/tree violet"
    },
    "#505070": {
        "name": "Muted Violet",
        "referenceRole": "occasional violet highlight"
    },
    "#103030": {
        "name": "Deep Teal",
        "referenceRole": "dark turquoise atmosphere"
    },
    "#103050": {
        "name": "Blue Teal",
        "referenceRole": "water/sky transition"
    },
    "#305050": {
        "name": "Slate Teal",
        "referenceRole": "water and atmospheric lift"
    },
    "#305070": {
        "name": "Cool Blue Lift",
        "referenceRole": "small cool reflections"
    },
    "#626978": {
        "name": "Moon Shadow",
        "referenceRole": "cool gray-blue moon body"
    },
    "#D8DD72": {
        "name": "Moon Glow",
        "referenceRole": "yellow-green crescent highlight"
    },
    "#EEF28B": {
        "name": "Moon Core",
        "referenceRole": "brightest lunar accent"
    }
};

    function describe(hex){
        hex=hex.toUpperCase();
        const {rgb,oklab,hue}=PikoRelationships;
        const [L,a,b]=oklab(rgb(hex));
        const C=Math.hypot(a,b),H=hue(a,b);
        const tone=L<.30?"Deep":L<.45?"Dark":L<.70?"Medium":L<.85?"Light":"Pale";
        let family;
        if(C<.018){
            family=L<.25?"Black":L>.92?"White":"Gray";
        }else if(H<15||H>=345){
            family=L>.70?"Rose Pink":"Rose";
        }else if(H<55){
            family=C<.075?"Earth Brown":L>.65?"Terracotta":"Red";
        }else if(H<100){
            family=L<.55?"Umber":C<.065?"Sand":"Ochre";
        }else if(H<145){
            family=C<.08?"Olive":"Yellow Green";
        }else if(H<190){
            family="Green";
        }else if(H<235){
            family=C<.065?"Slate Teal":"Teal";
        }else if(H<285){
            family=L<.45?"Indigo":C<.065?"Slate Blue":"Blue";
        }else{
            family=L<.45?"Plum":"Violet";
        }

        const saturation=C<.018?"Near-neutral":C<.065?"Muted":C<.14?"Moderate chroma":"High chroma";
        const role=L<.30?"deep shadow":L<.45?"shadow":L<.70?"midtone":L<.85?"light tone":"highlight";
        const name=original[hex]?.name ||
            (family==="Black"||family==="White"?family:`${tone} ${family}`);
        return {
            name,hex,
            description:`${saturation} ${family.toLowerCase()} · ${role}`,
            provenance:original[hex]?"Original Piko vocabulary":"Automatic perceptual name"
        };
    }
    return {describe};
})();
