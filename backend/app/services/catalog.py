"""The list of denoising methods, with the neural network's true status."""
from __future__ import annotations

from sqlalchemy.orm import Session

from ai_models.inference import model_card

from ..models import ModelInfo

CLASSICAL = (
    ("starlet", "Starlet wavelets", "Removes detail that cannot be told apart from noise at each size. A standard method in astronomy."),
    ("nlm", "Non-local means", "Averages patches that look alike. Good on smooth skies."),
    ("bilateral", "Bilateral filter", "A quick edge-keeping blur. Slightly softens faint stars."),
)
TRAINED_ON = {"simulated": "simulated skies only", "paired": "real noisy and clean photo pairs", "noisy-only": "real noisy photos"}


def sync_models(db: Session) -> None:
    for key, name, text in CLASSICAL:
        db.merge(ModelInfo(id=key, name=name, kind="classical", status="ready", description=text, card={}))
    card = model_card()
    source = TRAINED_ON.get(card.get("training_data", ""))
    text = (f"A neural network that predicts the noise and subtracts it. Trained on {source}." if source
            else "No trained weights are installed. Run the training script to create them.")
    db.merge(ModelInfo(id="dncnn", name=card.get("name", "AstroFix DnCNN"), kind="neural",
                       status=card["status"], description=text, card=card))
    db.commit()
