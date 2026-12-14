# Ledger Lens

A portfolio and learning project: a small web interface for **credit card fraud detection with machine learning**. You paste one transaction row, and a trained model returns an estimated fraud probability for an analyst to review.

**Live demo:** https://ionronit.github.io/ledger-lens/
**Model API:** https://huggingface.co/spaces/ionronit/ledger-lens-api

> **This is a demo, not a production fraud system.** The model's output is informational only. It is not financial advice and must never be used as an automatic payment decision.

## How it works

```
Browser (GitHub Pages)  ──►  Hugging Face Space (Gradio API)  ──►  scikit-learn model
  HTML, CSS, vanilla JS        loads model.joblib                    RandomForestClassifier
```

1. The static site (this repository) runs entirely in the browser. It has no framework and no build step.
2. It sends one row of 30 numbers to a public API hosted on a Hugging Face Space.
3. The Space returns `fraud_probability`, and the page displays it with a short explanation.

The page checks the API when it loads. If the model service can't be reached, the "Analyze transaction" button stays disabled.

## The model

- **Algorithm:** random forest (50 trees, balanced class weights) from scikit-learn 1.6.1.
- **Data:** the public [Credit Card Fraud Detection dataset](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) from the Machine Learning Group at ULB, hosted on Kaggle. Please check the dataset page for its license and citation requirements.
- **Input:** 30 numeric fields: `Time`, `V1` to `V28` and `Amount`. `V1` to `V28` are anonymized features produced by the dataset's authors, which is why the interface takes a pasted row instead of a normal form.
- **Output:** `fraud_probability`, a number from 0 to 1.

### Test results (20% held-out split)

| Class | Precision | Recall | F1 | Cases |
|---|---|---|---|---|
| Legitimate | 1.00 | 1.00 | 1.00 | 56,864 |
| Fraud | 0.96 | 0.73 | 0.83 | 98 |

Overall accuracy looks near-perfect because fraud is very rare in this data, so accuracy is not a useful measure here. The important figure is fraud **recall of 0.73**: the model missed roughly a quarter of fraud cases in testing, so a low probability does not mean a transaction is safe.

## Privacy and safety

- The site never asks for card numbers, CVV codes, PINs or any other payment details. The dataset's values are anonymized.
- No API keys or tokens exist in this repository or in the browser code. The Space is a public demo API with no authentication.
- Nothing you paste is stored by the website.

## Run it locally

No install is needed. Download the repository and open `index.html` in a browser.

To use your own model API, change the `space` address at the top of `script.js`. The API must expose a Gradio endpoint named `predict` that accepts one JSON string of the 30 fields and returns `{"fraud_probability": <number>}`.

## Sample rows

Visitors don't have the dataset, so `samples.json` holds a few real rows from the model's held-out test split (the 20% it never trained on). The "Load sample row" menu fills the input from that file. Each row shows the dataset's recorded label, which is the ground truth and not the model's answer. Opening `index.html` directly from disk blocks this file, so use the live site or run `python -m http.server` in the folder.

## Limitations

- The dataset is a public sample from 2013 European card transactions and doesn't reflect current fraud patterns.
- No threshold tuning, explainability or monitoring has been done.
- The Space runs on free hosting, so the first request after a quiet period can take a minute while it wakes up.

## Credits

Dataset: Machine Learning Group, Université Libre de Bruxelles (ULB). Fonts: Instrument Serif and IBM Plex via Google Fonts.
