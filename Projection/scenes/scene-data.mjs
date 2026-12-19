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
  "categories": [
    {
      "id": "translational",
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
      "label": "Моменты инерции и силы",
      "phenomena": [
        {
          "id": "compare",
          "label": "Сравнение: центр vs край"
        },
        {
          "id": "single",
          "label": "Тело + рычаг"
        }
      ],
      "sceneParams": {}
    },
    {
      "id": "ballistics",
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
