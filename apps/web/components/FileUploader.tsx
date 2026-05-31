"use client";

import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { Upload, Loader2 } from "lucide-react";

interface Props {
  onUploaded: (paths: string[], names: string[]) => void;
}

export function FileUploader({ onUploaded }: Props) {
  const [uploading, setUploading] = useState(false);

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (acceptedFiles.length === 0) return;
      setUploading(true);
      try {
        const formData = new FormData();
        for (const file of acceptedFiles) formData.append("files", file);

        const res = await fetch("/api/upload", { method: "POST", body: formData });
        const data = await res.json();
        onUploaded(data.paths, acceptedFiles.map((f) => f.name));
      } catch (err) {
        console.error("Upload failed", err);
      } finally {
        setUploading(false);
      }
    },
    [onUploaded]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: true,
  });

  return (
    <div
      {...getRootProps()}
      className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
        isDragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
      }`}
    >
      <input {...getInputProps()} />
      <div className="flex flex-col items-center gap-1">
        {uploading ? (
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        ) : (
          <Upload className="w-5 h-5 text-muted-foreground" />
        )}
        <p className="text-xs text-muted-foreground">
          {isDragActive ? "Drop here" : uploading ? "Uploading..." : "Drop files or click"}
        </p>
        <p className="text-xs text-muted-foreground/60">
          Excel, PPTX, PDF, CSV, and more
        </p>
      </div>
    </div>
  );
}
