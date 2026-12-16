import logging
from pathlib import Path

import numpy as np
import PIL
import torch
from omegaconf import OmegaConf
from PIL import Image
from torchvision.transforms.functional import resize, to_tensor

from divevision.models.CEVAE.building.from_config import instantiate_from_config
from divevision.src.models.abstract_model import AbstractModel


class CVAEModelWrapper(AbstractModel):

    name = "CVAE"

    def __init__(
        self,
        config_file: str = "divevision/models/CEVAE/configs/cevae_GAN_lsui.yaml",
        device=torch.device("cpu"),
        **kwargs,
    ):
        super().__init__()

        # Check if config file exists
        assert (
            Path(config_file).resolve().exists()
        ), f"Cannot find configuration file at: {config_file}"

        # Re-use the instanciation technique of the original project, with a .yaml file containing all necessary parameters
        config = OmegaConf.load(config_file)
        self.model_implementation = instantiate_from_config(config.model)

        # Retrieve the checkpoint path from config
        self.checkpoint_path = config.model.params.ckpt_path

        self.load_checkpoint(device)
        self.eval()  # inference only: dropout off, stored BatchNorm statistics

    def load_checkpoint(self, device: torch.device) -> None:
        self.model_implementation.to(device)
        checkpoint_path = Path(self.checkpoint_path).resolve()
        if not checkpoint_path.exists():
            logging.warning(f"Could not find checkpoint at: {checkpoint_path}")
        else:
            checkpoint = torch.load(
                checkpoint_path,
                weights_only=False,
                map_location=device,
            )
            self.model_implementation.load_state_dict(
                checkpoint["state_dict"], strict=False
            )

    def forward(self, preprocessed_image: torch.Tensor) -> torch.Tensor:
        # Check if the input has a batch dimension (N) and add it if not
        if preprocessed_image.ndim == 3:
            preprocessed_image = torch.unsqueeze(preprocessed_image, dim=0)
        elif preprocessed_image.ndim != 4:
            raise ValueError("Input must be a tensor of shape (N, C, H, W)")

        # Get the Model Implementation output
        return self.model_implementation.forward(preprocessed_image)

    def preprocessing(
        self, degraded_image: Image.Image | list[Image.Image]
    ) -> torch.Tensor:
        def preprocessing_single_image(img: Image.Image) -> torch.Tensor:
            # Preprocessing function is gathered from original ce-vae github implementation
            img = resize(
                img,
                (256, 256),
                interpolation=Image.Resampling.LANCZOS,
            )
            tensor = to_tensor(img)
            if tensor.size()[1] < 3:
                tensor = torch.cat([tensor, tensor, tensor], dim=1)
            return 2.0 * tensor - 1.0  # Resample values from [0, 1] to [-1, 1]

        if isinstance(degraded_image, list):
            preprocessed_images = [
                preprocessing_single_image(item) for item in degraded_image
            ]
            return torch.stack(preprocessed_images, dim=0)
        return preprocessing_single_image(degraded_image)

    def postprocessing(self, model_output: torch.Tensor) -> list[Image.Image]:
        def postprocessing_single_image(tensor: torch.Tensor) -> Image.Image:
            tensor = tensor.detach()
            tensor = tensor.clamp(-1, 1)
            tensor = (tensor + 1.0) / 2.0
            array = tensor.permute(1, 2, 0).numpy()
            array = (255 * array).astype(np.uint8)
            img = Image.fromarray(array)
            if not img.mode == "RGB":
                img = img.convert("RGB")
            return img

        if model_output.ndim == 4:
            return [postprocessing_single_image(t) for t in model_output]
        elif model_output.ndim == 3:
            return [postprocessing_single_image(model_output)]
        else:
            raise ValueError("Output tensor must be either a single or batched tensor.")
