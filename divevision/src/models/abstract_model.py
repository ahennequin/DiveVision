from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

import torch
from torch.nn import Module

from . import _enhancement_model_registry


class AbstractModel(ABC, Module):
    """Abstract class for all Enhancement Models."""

    name: str

    def __init_subclass__(cls):
        # Register subclasses in the global registry when they are defined
        _enhancement_model_registry[cls.name] = cls

    @classmethod
    def get_model(cls, model_name: str) -> "AbstractModel":
        """Load the registered Enhancement Model named `model_name`."""
        return _enhancement_model_registry[model_name]()

    def predict(self, degraded_image: Any) -> Any:
        return self.postprocessing(self.forward(self.preprocessing(degraded_image)))

    @abstractmethod
    def preprocessing(self, degraded_image: Any) -> torch.Tensor:
        """Preprocess the Degraded Image."""
        raise NotImplementedError

    def normalize_output(self, model_output: torch.Tensor) -> torch.Tensor:
        """Map `forward`'s output to the values postprocessing and the metrics use."""
        return model_output

    @abstractmethod
    def postprocessing(self, model_output: torch.Tensor) -> Any:
        """Postprocess the model output into an Enhanced Image."""
        raise NotImplementedError

    def load_checkpoint(self, device: torch.device) -> None:
        self.model_implementation.to(device)
        if self.checkpoint_path is None:
            return
        self.model_implementation.load_state_dict(
            torch.load(
                Path(self.checkpoint_path).resolve(),
                weights_only=True,
                map_location=device,
            )
        )
