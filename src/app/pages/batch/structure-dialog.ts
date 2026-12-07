import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { StructureElement } from '../../services/metacheck-api.service';
import { objectModelKey } from '../../i18n/metacheck-translation-keys';
import { ndkObjectContext } from './ndk-profile';

export interface StructureDialogData {
  mode: 'add' | 'move' | 'delete';
  selectionCount?: number;
  node: StructureElement;
  elements?: readonly StructureElement[];
  types: readonly string[];
  parents: readonly { node: StructureElement; title: string }[];
}
export interface StructureDialogResult { type: string; title: string; parentId: string; }

@Component({
  selector: 'app-structure-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe],
  templateUrl: './structure-dialog.html',
  styleUrl: './structure-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StructureDialog {
  readonly data = inject<StructureDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<StructureDialog, StructureDialogResult>);
  protected modelKey(model: string, node = this.data.node): string {
    const context = ndkObjectContext(node.id, model, this.data.elements ?? [this.data.node]);
    return objectModelKey(model, context.hierarchy);
  }
  protected readonly form = new FormGroup({
    type: new FormControl(this.data.types[0] ?? '', { nonNullable: true }),
    title: new FormControl('', { nonNullable: true, validators: this.data.mode === 'add' ? [Validators.required, Validators.pattern(/\S/)] : [] }),
    parentId: new FormControl(this.data.parents[0]?.node.id ?? this.data.node.id, { nonNullable: true }),
  });
  protected submit(): void {
    if (this.form.invalid) return;
    const result = this.form.getRawValue();
    this.ref.close({ ...result, title: result.title.trim() });
  }
}
