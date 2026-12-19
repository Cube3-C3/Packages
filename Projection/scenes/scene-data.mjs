const source = {
  "duration": 5.0,
  "maxIndex": 200,
  "shapes": [
    {
      "id": "box",
      "label": "Брусок"
    },
    {
      "id": "sphere",
      "label": "Сфера"
    },
    {
      "id": "cylinder",
      "label": "Цилиндр"
    },
    {
      "id": "ring",
      "label": "Кольцо"
    },
    {
      "id": "cone",
      "label": "Конус"
    },
    {
      "id": "dumbbell",
      "label": "Гантель"
    }
  ],
  "bindings": [
    ["P004", "translational", "straight", "s", "source vector school_coordinate school_vector"],
    ["P002", "translational", "straight", "a", "source delta"],
    ["P049", "translational", "straight", "v", "source vector"],
    ["P001", "translational", "circle", "s v"],
    ["P051", "translational", "circle", "a", "source vector"],
    ["P052", "translational", "circle", "v T", "source cross"],
    ["P102", "translational", "circle", "T"],
    ["P004", "ballistics", "vacuum_only compare", "y", "source vector school_coordinate school_vector", "1"],
    ["P049", "ballistics", "vacuum_only compare", "vy", "source vector", "1"],
    ["P056", "ballistics", "vacuum_only medium_only compare", "Fg", "source vector"],
    ["P007", "ballistics", "vacuum_only medium_only compare", "Ek balance", "source dot"],
    ["P062", "ballistics", "vacuum_only medium_only compare", "Ep balance"],
    ["P064", "ballistics", "vacuum_only compare", "E balance", "source gravity", "1"],
    ["P117", "rotational", "x y z", "phi omega"],
    ["P118", "rotational", "x y z", "omega eps", "source finite_average"],
    ["P119", "rotational", "x y z", "eps R"],
    ["P051", "rotational", "x y z", "eps R", "angular"],
    ["P052", "rotational", "x y z", "omega R", "angular"],
    ["P053", "impulse", "elastic inelastic transfer", "p1 p2 momenta", "source vector"],
    ["P055", "impulse", "elastic inelastic transfer", "p momenta", "source vector", "\u03a3"],
    ["P054", "impulse", "elastic inelastic transfer", "delta delta2", "impulse"],
    ["P007", "impulse", "elastic inelastic transfer", "K1 K2 balance", "source dot"],
    ["P011", "inertia", "compare single", "eps", "source cross"],
    ["P120", "inertia", "compare single", "eps omega"],
    ["P121", "inertia", "compare", "eps", "source", "1"],
    ["P122", "inertia", "compare", "eps", "source", "2"],
    ["P121", "inertia", "single", "eps", "source", "1", "cylinder"],
    ["P122", "inertia", "single", "eps", "source", "1", "ring"]
  ],
  "categories": [
    {
      "id": "translational",
      "study": {"name": ["Translation", "Поступательное движение"], "domains": ["kinematics"], "phenomenon": "straight"},
      "label": "Поступательное",
      "phenomena": [
        {
          "id": "straight",
          "label": "Прямая ось"
        },
        {
          "id": "circle",
          "label": "По окружности"
        }
      ],
      "sceneParams": {}
    },
    {
      "id": "rotational",
      "study": {"name": ["Rotation", "Вращательное движение"], "domains": ["kinematics"]},
      "label": "Вращательное",
      "phenomena": [
        {
          "id": "x",
          "label": "Ось X",
          "color": "#ff3b4e"
        },
        {
          "id": "y",
          "label": "Ось Y",
          "color": "#8be9fd"
        },
        {
          "id": "z",
          "label": "Ось Z",
          "color": "#ffd43b"
        }
      ],
      "sceneParams": {}
    },
    {
      "id": "impulse",
      "study": {"name": ["Momentum", "Импульс"], "domains": ["dynamics"], "phenomenon": "elastic"},
      "label": "Импульсное взаимодействие",
      "phenomena": [
        {
          "id": "elastic",
          "label": "Упругий удар"
        },
        {
          "id": "inelastic",
          "label": "Неупругое сцепление"
        },
        {
          "id": "transfer",
          "label": "Передача покоящемуся"
        }
      ],
      "sceneParams": {}
    },
    {
      "id": "inertia",
      "study": {"name": ["Moment of inertia", "Момент инерции"], "domains": ["mechanics"]},
      "label": "Моменты инерции и силы",
      "phenomena": [
        {
          "id": "compare",
          "label": "Сравнение цилиндров"
        },
        {
          "id": "single",
          "label": "Один цилиндр"
        }
      ],
      "sceneParams": {}
    },
    {
      "id": "ballistics",
      "study": {"name": ["Ballistics", "Баллистика"], "domains": ["mechanics", "dynamics", "kinematics"], "phenomenon": "vacuum_only", "first": true},
      "label": "Баллистика",
      "phenomena": [
        {
          "id": "compare",
          "label": "Среда vs Вакуум"
        },
        {
          "id": "medium_only",
          "label": "Сопротивление среды"
        },
        {
          "id": "vacuum_only",
          "label": "Без сопротивления"
        }
      ],
      "sceneParams": {
        "v0": 28.0,
        "angle_deg": 42.0,
        "gravity": 9.81,
        "drag_k": 0.0145,
        "body_shape": "$selected_shape",
        "body_scale": 0.68
      }
    }
  ]
};

function deepFreeze(x){if(x&&typeof x==='object'){for(const v of Object.values(x))deepFreeze(v);Object.freeze(x)}return x}
export const data=deepFreeze(source);
