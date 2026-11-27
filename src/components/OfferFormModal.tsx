import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { ActiveOffer, ProductCategory } from '../types/trade';
import { PRODUCT_CATEGORIES } from '../types/trade';

interface OfferFormModalProps {
  isOpen: boolean;
  editingOffer: ActiveOffer | null;
  onClose: () => void;
  onSave: (offerData: ActiveOffer) => void;
  onDelete?: (offerId: string) => void;
}

export function OfferFormModal({
  isOpen,
  editingOffer,
  onClose,
  onSave,
  onDelete,
}: OfferFormModalProps) {
  const [product, setProduct] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Miúdos');
  const [sifsText, setSifsText] = useState('');
  const [brandsText, setBrandsText] = useState('');
  const [packaging, setPackaging] = useState('Caixas papelão 20 kg (poly-lined)');
  const [fclCount, setFclCount] = useState('2');
  const [weightPerFclTons, setWeightPerFclTons] = useState('27');
  const [priceCfrUsdPerTon, setPriceCfrUsdPerTon] = useState('2400');
  const [shipmentWindow, setShipmentWindow] = useState('Dez/Jan');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    if (editingOffer) {
      setProduct(editingOffer.product);
      setCategory(editingOffer.category);
      setSifsText(editingOffer.sifCodes.join(', '));
      setBrandsText((editingOffer.brands || []).join(', '));
      setPackaging(editingOffer.packaging);
      setFclCount(String(editingOffer.fclCount));
      setWeightPerFclTons(String(editingOffer.weightPerFclTons));
      setPriceCfrUsdPerTon(String(editingOffer.priceCfrUsdPerTon));
      setShipmentWindow(editingOffer.shipmentWindow || 'Dez/Jan');
      setNotes(editingOffer.notes || '');
    } else {
      setProduct('');
      setCategory('Miúdos');
      setSifsText('SIF 1758, SIF 2051');
      setBrandsText('');
      setPackaging('Caixas papelão 20 kg (poly-lined)');
      setFclCount('2');
      setWeightPerFclTons('27');
      setPriceCfrUsdPerTon('2400');
      setShipmentWindow('Dez/Jan');
      setNotes('');
    }
  }, [isOpen, editingOffer]);

  if (!isOpen) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!product.trim()) {
      setFormError('O nome do Produto é obrigatório.');
      return;
    }

    const sifCodes = sifsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const brands = brandsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const savedOffer: ActiveOffer = {
      id: editingOffer?.id || `offer-${Date.now()}`,
      product: product.trim(),
      category,
      packaging: packaging.trim() || 'Caixas papelão 20 kg',
      fclCount: Math.max(0, Number(fclCount) || 0),
      weightPerFclTons: Math.max(1, Number(weightPerFclTons) || 27),
      priceCfrUsdPerTon: Math.max(0, Number(priceCfrUsdPerTon) || 0),
      sifCodes: sifCodes.length > 0 ? sifCodes : ['SIF a definir'],
      brands: brands.length > 0 ? brands : undefined,
      shipmentWindow: shipmentWindow.trim() || 'Dez/Jan',
      notes: notes.trim() || undefined,
    };

    onSave(savedOffer);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-offer-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <h2 id="modal-offer-title" className="text-lg font-bold text-[#1F3864]">
            {editingOffer ? `Editar Oferta — ${editingOffer.product}` : 'Cadastrar Nova Oferta'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar cadastro de oferta"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
              {formError}
            </div>
          )}

          {/* Produto & SIFs / Marcas */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-[#1F3864]">
              Produto &amp; SIFs / Marcas
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="offer-product" className="block text-xs font-semibold text-slate-700 mb-1">
                  Produto *
                </label>
                <input
                  id="offer-product"
                  type="text"
                  required
                  value={product}
                  onChange={(e) => setProduct(e.target.value)}
                  placeholder="Ex: Beef Mask"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
                />
              </div>

              <div>
                <label htmlFor="offer-category" className="block text-xs font-semibold text-slate-700 mb-1">
                  Categoria
                </label>
                <select
                  id="offer-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductCategory)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
                >
                  {PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="offer-sifs" className="block text-xs font-semibold text-slate-700 mb-1">
                  SIFs / Plantas (separados por vírgula)
                </label>
                <input
                  id="offer-sifs"
                  type="text"
                  value={sifsText}
                  onChange={(e) => setSifsText(e.target.value)}
                  placeholder="Ex: SIF 1758, SIF 2051"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
                />
              </div>

              <div>
                <label htmlFor="offer-brands" className="block text-xs font-semibold text-slate-700 mb-1">
                  Marcas (separadas por vírgula)
                </label>
                <input
                  id="offer-brands"
                  type="text"
                  value={brandsText}
                  onChange={(e) => setBrandsText(e.target.value)}
                  placeholder="Ex: Minerva, Marfrig, GBC Select"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="offer-packaging" className="block text-xs font-semibold text-slate-700 mb-1">
                Embalagem
              </label>
              <input
                id="offer-packaging"
                type="text"
                value={packaging}
                onChange={(e) => setPackaging(e.target.value)}
                placeholder="Ex: Caixas papelão 20 kg (poly-lined)"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>

            <div>
              <label htmlFor="offer-window" className="block text-xs font-semibold text-slate-700 mb-1">
                Janela de Embarque
              </label>
              <input
                id="offer-window"
                type="text"
                value={shipmentWindow}
                onChange={(e) => setShipmentWindow(e.target.value)}
                placeholder="Ex: Dez/Jan"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="offer-fcl" className="block text-xs font-semibold text-slate-700 mb-1">
                Qtd FCL
              </label>
              <input
                id="offer-fcl"
                type="number"
                min="0"
                step="1"
                value={fclCount}
                onChange={(e) => setFclCount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>

            <div>
              <label htmlFor="offer-weight" className="block text-xs font-semibold text-slate-700 mb-1">
                Peso / FCL (t)
              </label>
              <input
                id="offer-weight"
                type="number"
                min="1"
                step="0.5"
                value={weightPerFclTons}
                onChange={(e) => setWeightPerFclTons(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>

            <div>
              <label htmlFor="offer-price" className="block text-xs font-semibold text-slate-700 mb-1">
                Preço CFR (USD/t)
              </label>
              <input
                id="offer-price"
                type="number"
                min="0"
                step="10"
                value={priceCfrUsdPerTon}
                onChange={(e) => setPriceCfrUsdPerTon(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="offer-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Observações Comerciais (opcional)
            </label>
            <input
              id="offer-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Habilitado Halal / SFDA, congelado -18°C"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <div>
              {editingOffer && onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(editingOffer.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Excluir Oferta
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] rounded-lg"
              >
                {editingOffer ? 'Salvar Oferta' : 'Cadastrar Oferta'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
