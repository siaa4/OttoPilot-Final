"""
base_tool.py - The parent class every tool inherits from.


    Python marks abstract methods with @abstractmethod. If a child class
    forgets to write run(), Python refuses to create it (like a compile error).
"""

import json
from abc import ABC, abstractmethod


class BaseTool(ABC):
    # Every child class MUST set these three class attributes.
    name = "base_tool"
    description = "Describe what the tool does so Claude knows when to use it."
    input_schema = {"type": "object", "properties": {}}

    @abstractmethod
    def run(self, **kwargs):
       
        ...

    def to_claude_schema(self):
        """The exact dict format Claude's tool-use API expects."""
        return {
            "name": self.name,
            "description": self.description,
            "input_schema": self.input_schema,
        }

    def run_as_json(self, tool_input):
        """Run the tool and ALWAYS return a JSON string.
        If something breaks, we send the error to Claude instead of crashing,
        so the agent can try something else (e.g. a different search)."""
        try:
            result = self.run(**tool_input)
            return json.dumps(result)
        except Exception as error:
            return json.dumps({"error": f"{self.name} failed: {error}"})
